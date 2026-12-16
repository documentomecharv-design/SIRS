import fs from 'fs';
import { GoogleGenAI, Type } from '@google/genai';
import mammoth from 'mammoth';
import type { Candidate, JobPosition } from '../shared/types.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY no está configurada en el servidor (Settings > Secrets).');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface ExtractedCVResult {
  nombreCompleto: string;
  rut: string;
  telefono: string;
  correo: string;
  domicilio: string;
  profesion: string;
  formacionAcademica: string;
  experienciaLaboral: string;
  resumenIA: string;
  informacionFaltante: string[];
  competenciasDetectadas: string[];
}

export async function extractResumeWithAI(
  filePath: string,
  mimeType: string,
  originalName: string
): Promise<ExtractedCVResult> {
  const ai = getGeminiClient();
  const ext = originalName.toLowerCase().split('.').pop() || '';

  const prompt = `Analiza cuidadosamente este currículum vitae (OCR y análisis documental) y extrae los datos estructurados en español.
Si algún dato no aparece explícitamente en el documento, devuelve cadena vacía "" para ese campo y regístralo en "informacionFaltante".
Presta especial atención al RUT chileno (si existe), teléfono, correo electrónico, domicilio/ciudad, profesión principal, formación académica y experiencia laboral resumida.
Genera además un resumen ejecutivo objetivo de máximo 3 líneas en "resumenIA" y lista las competencias técnicas o blandas detectadas.`;

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      nombreCompleto: { type: Type.STRING },
      rut: { type: Type.STRING },
      telefono: { type: Type.STRING },
      correo: { type: Type.STRING },
      domicilio: { type: Type.STRING },
      profesion: { type: Type.STRING },
      formacionAcademica: { type: Type.STRING },
      experienciaLaboral: { type: Type.STRING },
      resumenIA: { type: Type.STRING },
      informacionFaltante: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
      },
      competenciasDetectadas: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
      },
    },
    required: [
      'nombreCompleto',
      'rut',
      'telefono',
      'correo',
      'domicilio',
      'profesion',
      'formacionAcademica',
      'experienciaLaboral',
      'resumenIA',
      'informacionFaltante',
      'competenciasDetectadas',
    ],
  };

  const isMultimodalBinary =
    mimeType === 'application/pdf' ||
    mimeType.startsWith('image/') ||
    ext === 'pdf' ||
    ext === 'jpg' ||
    ext === 'jpeg' ||
    ext === 'png' ||
    ext === 'webp';

  let contents: unknown;

  if (isMultimodalBinary) {
    const actualMime =
      ext === 'pdf'
        ? 'application/pdf'
        : ext === 'png'
          ? 'image/png'
          : ext === 'webp'
            ? 'image/webp'
            : ext === 'jpg' || ext === 'jpeg'
              ? 'image/jpeg'
              : mimeType;
    const base64Data = fs.readFileSync(filePath).toString('base64');
    contents = {
      parts: [
        {
          inlineData: {
            mimeType: actualMime,
            data: base64Data,
          },
        },
        { text: prompt },
      ],
    };
  } else if (ext === 'docx' || mimeType.includes('wordprocessingml')) {
    const result = await mammoth.extractRawText({ path: filePath });
    const textContent = result.value?.trim() || '';
    if (!textContent) {
      throw new Error('No se pudo extraer texto legible del archivo Word (.docx).');
    }
    contents = `${prompt}\n\nContenido del currículum:\n${textContent}`;
  } else {
    // .doc, .txt, .rtf fallback text extraction
    const rawBuf = fs.readFileSync(filePath);
    const cleaned = rawBuf.toString('utf-8').replace(/[^\x20-\x7E\u00C0-\u017F\n\r\t]/g, ' ');
    contents = `${prompt}\n\nContenido extraído del documento (${originalName}):\n${cleaned.slice(0, 30000)}`;
  }

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: contents as string,
    config: {
      systemInstruction:
        'Eres un especialista en extracción documental y análisis de currículums para Recursos Humanos de MECHARV S.A. Responde únicamente con JSON válido acorde al esquema.',
      responseMimeType: 'application/json',
      responseSchema,
    },
  });

  const rawText = response.text?.trim();
  if (!rawText) {
    throw new Error('El modelo de IA no devolvió respuesta al analizar el currículum.');
  }
  return JSON.parse(rawText) as ExtractedCVResult;
}

export interface ProfileMatchResult {
  resumenCV: string;
  perfilMatchPorcentaje: number;
  fortalezasMatch: string[];
  brechasDetectadas: string[];
  informacionFaltante: string[];
  preguntasSugeridas: string[];
}

export async function analyzeCandidateAgainstPosition(
  candidate: Candidate,
  position: JobPosition
): Promise<ProfileMatchResult> {
  const ai = getGeminiClient();

  const prompt = `Evalúa objetivamente el ajuste entre el candidato y los requisitos del cargo para apoyar al equipo evaluador de Recursos Humanos (nunca reemplaza el criterio humano).

CARGO: ${position.titulo}
ÁREA: ${position.area}
REQUISITOS DEL CARGO:
- ${position.requisitos.join('\n- ')}

COMPETENCIAS CLAVE:
- ${position.competencias.join('\n- ')}

ANTECEDENTES DEL CANDIDATO:
Nombre: ${candidate.nombreCompleto}
Profesión: ${candidate.profesion}
Formación Académica: ${candidate.formacionAcademica}
Experiencia Laboral: ${candidate.experienciaLaboral}
Pretensión de renta: $${candidate.pretensionRenta} (Referencia del cargo: $${position.rentaReferencia})
Disponibilidad: ${candidate.disponibilidad}

Devuelve un porcentaje orientativo de afinidad (0 a 100), un resumen breve, fortalezas alineadas, brechas o puntos a validar, información faltante en la ficha, y 4 preguntas técnicas/conductuales sugeridas para la entrevista.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction:
        'Eres un asistente analítico para evaluadores de selección en MECHARV S.A. Actúas exclusivamente como apoyo informativo para evaluadores humanos.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          resumenCV: { type: Type.STRING },
          perfilMatchPorcentaje: { type: Type.INTEGER },
          fortalezasMatch: { type: Type.ARRAY, items: { type: Type.STRING } },
          brechasDetectadas: { type: Type.ARRAY, items: { type: Type.STRING } },
          informacionFaltante: { type: Type.ARRAY, items: { type: Type.STRING } },
          preguntasSugeridas: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: [
          'resumenCV',
          'perfilMatchPorcentaje',
          'fortalezasMatch',
          'brechasDetectadas',
          'informacionFaltante',
          'preguntasSugeridas',
        ],
      },
    },
  });

  const rawText = response.text?.trim();
  if (!rawText) {
    throw new Error('No se recibió análisis del perfil desde el servicio de IA.');
  }
  return JSON.parse(rawText) as ProfileMatchResult;
}

export interface ComparativeSheetResult {
  resumenComparativo: string;
  criterios: Array<{
    candidatoId: string;
    nombreCompleto: string;
    afinidadEstimada: number;
    puntosFuertes: string;
    riesgosOBrechas: string;
    focoEntrevista: string;
  }>;
}

export async function compareCandidatesWithAI(
  candidates: Candidate[],
  positionTitle: string
): Promise<ComparativeSheetResult> {
  const ai = getGeminiClient();

  const candidateText = candidates
    .map(
      (c, idx) =>
        `[${idx + 1}] ID: ${c.id} | Nombre: ${c.nombreCompleto} | Profesión: ${c.profesion} | Formación: ${c.formacionAcademica} | Experiencia: ${c.experienciaLaboral} | Pretensión Renta: $${c.pretensionRenta} | Etapa actual: ${c.etapaActual} | Ref: ${c.resultadoReferencias} | Téc: ${c.entrevistaTecnica.resultado}`
    )
    .join('\n\n');

  const prompt = `Prepara una ficha comparativa objetiva para el equipo de selección de MECHARV S.A. comparando los siguientes postulantes al cargo "${positionTitle}". Recuerda que esta tabla apoya la decisión humana y no toma decisiones autónomas.\n\n${candidateText}`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction:
        'Genera una comparación objetiva, clara y profesional en español para evaluadores de selección.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          resumenComparativo: { type: Type.STRING },
          criterios: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                candidatoId: { type: Type.STRING },
                nombreCompleto: { type: Type.STRING },
                afinidadEstimada: { type: Type.INTEGER },
                puntosFuertes: { type: Type.STRING },
                riesgosOBrechas: { type: Type.STRING },
                focoEntrevista: { type: Type.STRING },
              },
              required: [
                'candidatoId',
                'nombreCompleto',
                'afinidadEstimada',
                'puntosFuertes',
                'riesgosOBrechas',
                'focoEntrevista',
              ],
            },
          },
        },
        required: ['resumenComparativo', 'criterios'],
      },
    },
  });

  const rawText = response.text?.trim();
  if (!rawText) {
    throw new Error('No se recibió ficha comparativa desde el servicio de IA.');
  }
  return JSON.parse(rawText) as ComparativeSheetResult;
}

import { useState, type FormEvent } from 'react';
import { ShieldCheck, Lock, Mail, User, AlertCircle } from 'lucide-react';
import { api, setAuthToken } from '../lib/api.ts';
import type { PublicUser } from '../../shared/types.ts';

interface AuthViewProps {
  initialized: boolean;
  onAuthenticated: (user: PublicUser) => void;
  onInitialized: () => void;
}

export function AuthView({ initialized, onAuthenticated, onInitialized }: AuthViewProps) {
  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    if (!initialized) {
      if (password !== confirmPassword) {
        setError('Las contraseñas no coinciden.');
        return;
      }
      if (password.length < 6) {
        setError('La contraseña debe tener al menos 6 caracteres.');
        return;
      }
      setLoading(true);
      try {
        const res = await api.setupAdmin({ nombre, email, password });
        setAuthToken(res.token);
        onInitialized();
        onAuthenticated(res.user);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'No se pudo configurar el administrador.');
      } finally {
        setLoading(false);
      }
      return;
    }

    setLoading(true);
    try {
      const res = await api.login({ email, password });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al iniciar sesión.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F3F7F4] flex items-center justify-center p-6">
      <div className="w-full max-w-4xl bg-white border border-[#D4E2D9] rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left Corporate Panel */}
        <div className="lg:col-span-5 bg-[#0C291B] text-white p-8 flex flex-col justify-between">
          <div>
            <div className="bg-white rounded-lg p-3.5 inline-block mb-8">
              <img
                src="/assets/aistudio/LOGO_MECHARV_con_fondo_856d16d9.png"
                alt="Logo MECHARV S.A."
                className="h-14 w-auto object-contain"
                referrerPolicy="no-referrer"
              />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white leading-snug" style={{ textWrap: 'balance' }}>
              Sistema Integral de Reclutamiento y Selección
            </h1>
            <p className="mt-3 text-sm text-emerald-100/80 leading-relaxed">
              Plataforma corporativa de MECHARV S.A. para la gestión trazable de postulantes, evaluaciones confidenciales, tablero Kanban y contratación.
            </p>
          </div>

          <div className="mt-10 pt-6 border-t border-emerald-900/70 space-y-2.5 text-xs text-emerald-100/75">
            <p className="font-semibold text-emerald-300">Controles integrados</p>
            <p>Base de datos local en carpeta ./database/</p>
            <p>Acceso segmentado por perfil y auditoría de acciones</p>
            <p>Resguardo confidencial de informes psicolaborales</p>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="lg:col-span-7 p-8 sm:p-10 flex flex-col justify-center">
          <div className="mb-6">
            <h2 className="text-xl font-bold text-[#0F1F17]">
              {initialized ? 'Iniciar sesión en SIRS' : 'Configuración inicial del Administrador'}
            </h2>
            <p className="text-sm text-[#4A6355] mt-1">
              {initialized
                ? 'Ingrese sus credenciales corporativas asignadas para acceder según su rol.'
                : 'Cree la cuenta principal de Administrador del sistema para habilitar el acceso y gestionar usuarios.'}
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {!initialized && (
              <div>
                <label className="block text-xs font-semibold text-[#2E4739] mb-1.5">
                  Nombre completo del Administrador
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#6B8475] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={nombre}
                    onChange={(e) => setNombre(e.target.value)}
                    placeholder="Ej. Carolina Fuentealba"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-[#CBDAD0] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-700"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#2E4739] mb-1.5">
                Correo electrónico corporativo
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#6B8475] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="usuario@mecharv.cl"
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-[#CBDAD0] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-700"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#2E4739] mb-1.5">
                Contraseña
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#6B8475] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-[#CBDAD0] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-700"
                />
              </div>
            </div>

            {!initialized && (
              <div>
                <label className="block text-xs font-semibold text-[#2E4739] mb-1.5">
                  Confirmar contraseña
                </label>
                <div className="relative">
                  <ShieldCheck className="w-4 h-4 text-[#6B8475] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repita la contraseña"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-[#CBDAD0] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-700"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 py-2.5 px-4 bg-[#15803D] hover:bg-[#166534] text-white font-semibold text-sm rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
            >
              {loading
                ? 'Verificando...'
                : initialized
                  ? 'Ingresar al sistema'
                  : 'Crear Administrador e Iniciar'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

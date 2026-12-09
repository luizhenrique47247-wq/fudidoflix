import React, { useState, useEffect } from 'react';
import {
  signInWithEmailAndPassword,
  setPersistence,
  browserLocalPersistence
} from 'firebase/auth';
import { auth } from '../services/firebase';
import { Lock, AlertCircle, Loader2, Eye, EyeOff } from 'lucide-react';

const ADMIN_EMAIL = 'admin@fudidoflix.app';

export async function loginWithFirebase(password) {
  if (!password || !password.trim()) {
    throw new Error('Por favor, digite a senha de acesso.');
  }

  try {
    await setPersistence(auth, browserLocalPersistence);
    const userCredential = await signInWithEmailAndPassword(auth, ADMIN_EMAIL, password.trim());
    return userCredential.user;
  } catch (err) {
    console.error('Erro na autenticação Firebase:', err);
    if (err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') {
      throw new Error('Senha incorreta! Verifique e tente novamente.');
    } else if (err.code === 'auth/user-not-found') {
      throw new Error('Conta de acesso não cadastrada no servidor de autenticação.');
    } else if (err.code === 'auth/too-many-requests') {
      throw new Error('Muitas tentativas sem sucesso. Aguarde um instante.');
    } else if (err.code === 'auth/invalid-api-key' || err.code === 'auth/invalid-app-id') {
      throw new Error('Configuração de autenticação indisponível no momento.');
    } else {
      throw new Error('Falha ao autenticar. Verifique sua conexão e tente novamente.');
    }
  }
}

export default function Login({ onLoginSuccess }) {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [shakeError, setShakeError] = useState(false);
  const [allowBgVideo, setAllowBgVideo] = useState(true);

  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const saveData = Boolean(navigator.connection?.saveData);
    if (reduced || saveData) {
      setAllowBgVideo(false);
    }
  }, []);

  const triggerError = (msg) => {
    setErrorMsg(msg);
    setShakeError(false);
    setTimeout(() => setShakeError(true), 10);
  };

  const handleLogin = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    if (!password || !password.trim()) {
      triggerError('Por favor, digite a senha de acesso.');
      return;
    }

    setLoading(true);
    setErrorMsg('');

    try {
      await loginWithFirebase(password);
      sessionStorage.setItem('fudidoFlixAccess', 'granted');
      if (onLoginSuccess) {
        onLoginSuccess();
      }
    } catch (err) {
      triggerError(err.message || 'Senha incorreta! Tente novamente.');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen text-white relative select-none flex items-center justify-start pl-6 pr-6 md:pl-20 lg:pl-28 overflow-hidden font-sans bg-black">
      {/* Background Video (skipped under Save-Data or Reduced Motion) */}
      {allowBgVideo ? (
        <video
          autoPlay
          loop
          muted
          playsInline
          poster="./Cu1XfRE.png"
          className="fixed inset-0 w-full h-full object-cover z-0 scale-[1.02]"
        >
          <source src="./videologin.mp4" type="video/mp4" />
        </video>
      ) : (
        <div
          className="fixed inset-0 z-0 opacity-30 bg-cover bg-center"
          style={{ backgroundImage: "url('./Cu1XfRE.png')" }}
        />
      )}

      {/* Refined Cinematic Gradient Overlays */}
      <div className="fixed inset-0 bg-gradient-to-r from-black/90 via-black/55 to-black/25 pointer-events-none z-10" />
      <div className="fixed inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/60 pointer-events-none z-10" />

      {/* Official Netflix-style Top-Left Wordmark */}
      <header className="fixed top-0 left-0 right-0 px-6 md:px-14 py-6 z-20 pointer-events-none">
        <span className="font-brand text-[#E50914] text-4xl md:text-5xl tracking-wider drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]">
          FUDIDOFLIX
        </span>
      </header>

      {/* Left-Aligned Netflix Dark Glass Card */}
      <div
        className={`relative z-20 w-full max-w-[440px] p-8 sm:p-12 bg-black/80 rounded-xl shadow-[0_25px_70px_rgba(0,0,0,0.85)] backdrop-blur-xl border border-white/10 animate-scale-up ${
          shakeError ? 'animate-shake' : ''
        }`}
      >
        <div className="mb-7">
          <h1 className="text-3xl font-bold text-white tracking-tight mb-2">
            Entrar
          </h1>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Informe sua senha para liberar o catálogo.
          </p>
        </div>

        {errorMsg && (
          <div className="mb-6 bg-[#e87c03]/15 border border-[#e87c03]/40 text-amber-200 text-xs font-medium px-4 py-3 rounded-[4px] flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-[#e87c03] shrink-0 mt-0.5" />
            <span className="leading-relaxed">{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          <div className="relative">
            <Lock className="w-4 h-4 text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errorMsg) setErrorMsg('');
              }}
              placeholder="Senha de Acesso"
              autoComplete="current-password"
              disabled={loading}
              autoFocus
              className="w-full bg-[#1f1f23]/90 border border-white/15 focus:border-white rounded-[4px] pl-11 pr-11 py-3.5 text-sm text-white placeholder-zinc-400 focus:outline-none transition-colors"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white transition-colors cursor-pointer p-1"
              aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          <button
            type="submit"
            disabled={loading || !password}
            className="w-full py-3.5 bg-[#E50914] hover:bg-[#c11119] active:scale-[0.99] text-white font-bold text-sm rounded-[4px] transition-all cursor-pointer flex items-center justify-center gap-2 disabled:bg-zinc-800 disabled:text-zinc-500 disabled:cursor-not-allowed shadow-lg"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Autenticando...</span>
              </>
            ) : (
              <span>Entrar</span>
            )}
          </button>
        </form>

        <p className="mt-6 text-xs text-zinc-500 leading-relaxed">
          Acesso privado protegido via Firebase Auth.
        </p>
      </div>
    </div>
  );
}

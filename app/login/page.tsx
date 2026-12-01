"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { sendPasswordResetEmail, signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "../../src/firebase/firebaseConfig";

export default function Login() {
  const router = useRouter();
  const [modo, setModo] = useState<"login" | "register" | "reset">("login");
  const [correo, setCorreo] = useState("");
  const [contrasena, setContrasena] = useState("");
  const [codigo, setCodigo] = useState("");
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [cargando, setCargando] = useState(false);
  const [nombre, setNombre] = useState("");
  const [apellido, setApellido] = useState("");

  const returnAfterSignIn = () => {
    const next = new URLSearchParams(window.location.search).get("next");
    if (next?.startsWith("/") && !next.startsWith("//") && !next.includes("\\")) {
      const destination = new URL(next, window.location.origin);
      if (destination.origin === window.location.origin && !destination.pathname.startsWith("//") && destination.pathname !== "/login") {
        router.push(destination.pathname + destination.search);
        return;
      }
    }
    router.push("/");
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setCargando(true);
    try {
      await signInWithEmailAndPassword(auth, correo, contrasena);
      returnAfterSignIn();
    } catch {
      setError("Correo o contraseña incorrectos");
    } finally {
      setCargando(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setMensaje("");
    setCargando(true);
    try {
      await sendPasswordResetEmail(auth, correo.trim());
      setMensaje("If an account exists for this email, you will receive a password reset link. Check your inbox and spam folder.");
    } catch (e: unknown) {
      const code = (e as { code?: string })?.code;
      if (code === "auth/invalid-email") {
        setError("Enter a valid email address.");
      } else if (code === "auth/too-many-requests") {
        setError("Too many attempts. Please try again later.");
      } else if (code === "auth/user-not-found") {
        setMensaje("If an account exists for this email, you will receive a password reset link. Check your inbox and spam folder.");
      } else {
        setError("We couldn't send the reset email. Please try again.");
      }
    } finally {
      setCargando(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setCargando(true);
    try {
      const res = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: correo,
          password: contrasena,
          accessCode: codigo,
          nombre,
          apellido,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Error de registro");

      await signInWithEmailAndPassword(auth, correo, contrasena);
      await auth.currentUser?.getIdToken(true);

      returnAfterSignIn();
    } catch (e: any) {
      setError(e?.message || "No se pudo registrar");
    } finally {
      setCargando(false);
    }
  };

  const title = modo === "login" ? "Sign in" : modo === "register" ? "Create account" : "Reset password";
  const subtitle =
    modo === "login"
      ? "Access your orders, files, and project tracking."
      : modo === "register"
      ? "Register using your access code to join the platform."
      : "Enter your account email and we’ll send you a password reset link.";

  return (
    <div
      className="min-h-screen flex items-center justify-center px-6 py-12 text-white relative overflow-hidden"
      style={{
        backgroundImage: "url('/fondo-bioana.jpg')",
        backgroundSize: "cover",
        backgroundPosition: "center",
      }}
    >
      {/* Overlay oscuro + degradado sutil (estilo pro como tu Home) */}
      <div className="absolute inset-0 bg-black/70" />
      <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-black/70 to-black/90" />

      <main className="relative w-full max-w-md">
        {/* Card glass */}
        <div className="rounded-3xl border border-white/10 bg-white/[0.04] backdrop-blur-xl shadow-[0_20px_80px_-40px_rgba(0,0,0,0.85)] p-6 sm:p-7">
          <div className="text-center">
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">
              {title}
            </h2>
            <p className="mt-2 text-sm text-white/70 leading-relaxed">
              {subtitle}
            </p>
          </div>

          <form
            onSubmit={modo === "login" ? handleLogin : modo === "register" ? handleRegister : handleResetPassword}
            className="mt-6 space-y-4"
          >
            {/* Email */}
            <div>
              <label className="block text-xs font-medium text-white/60 mb-2">
                Email
              </label>
              <input
                type="email"
                placeholder="name@bioana.com"
                value={correo}
                onChange={(e) => setCorreo(e.target.value)}
                className="w-full h-12 rounded-2xl px-4
                  border border-white/10 bg-white/[0.03] text-white placeholder:text-white/40
                  outline-none focus:ring-2 focus:ring-emerald-400/40 focus:border-white/20
                  transition"
                required
              />
            </div>

            {/* Password */}
            {modo !== "reset" && <div>
              <label className="block text-xs font-medium text-white/60 mb-2">
                Password
              </label>
              <input
                type="password"
                placeholder="••••••••"
                value={contrasena}
                onChange={(e) => setContrasena(e.target.value)}
                className="w-full h-12 rounded-2xl px-4
                  border border-white/10 bg-white/[0.03] text-white placeholder:text-white/40
                  outline-none focus:ring-2 focus:ring-emerald-400/40 focus:border-white/20
                  transition"
                required
              />
            </div>}

            {modo === "login" && (
              <div className="text-right">
                <button type="button" disabled={cargando} onClick={() => { setError(""); setMensaje(""); setContrasena(""); setModo("reset"); }} className="text-sm text-emerald-300 hover:text-emerald-200 hover:underline transition">
                  Forgot password?
                </button>
              </div>
            )}

            {/* Register-only fields */}
            {modo === "register" && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-white/60 mb-2">
                      Name
                    </label>
                    <input
                      type="text"
                      placeholder="Issac"
                      value={nombre}
                      onChange={(e) => setNombre(e.target.value)}
                      className="w-full h-12 rounded-2xl px-4
                        border border-white/10 bg-white/[0.03] text-white placeholder:text-white/40
                        outline-none focus:ring-2 focus:ring-emerald-400/40 focus:border-white/20
                        transition"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-white/60 mb-2">
                      Last name
                    </label>
                    <input
                      type="text"
                      placeholder="Newton"
                      value={apellido}
                      onChange={(e) => setApellido(e.target.value)}
                      className="w-full h-12 rounded-2xl px-4
                        border border-white/10 bg-white/[0.03] text-white placeholder:text-white/40
                        outline-none focus:ring-2 focus:ring-emerald-400/40 focus:border-white/20
                        transition"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-white/60 mb-2">
                    Access code
                  </label>
                  <input
                    type="text"
                    placeholder="Enter your registration code"
                    value={codigo}
                    onChange={(e) => setCodigo(e.target.value)}
                    className="w-full h-12 rounded-2xl px-4
                      border border-white/10 bg-white/[0.03] text-white placeholder:text-white/40
                      outline-none focus:ring-2 focus:ring-emerald-400/40 focus:border-white/20
                      transition"
                    required
                  />
                </div>
              </div>
            )}

            {/* Error */}
            {error && (
              <div className="rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                {error}
              </div>
            )}

            {mensaje && (
              <div role="status" className="rounded-2xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-100">
                {mensaje}
              </div>
            )}

            {/* Submit */}
            <button
              type="submit"
              disabled={cargando}
              className="w-full h-14 rounded-2xl font-semibold text-lg
                bg-gradient-to-r from-emerald-400 to-teal-500 text-black
                shadow-[0_18px_50px_-20px_rgba(45,212,191,0.6)]
                hover:brightness-110 hover:-translate-y-[1px] transition
                disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:translate-y-0"
            >
              {cargando
                ? modo === "login"
                  ? "Signing in..."
                  : modo === "register" ? "Creating..." : "Sending..."
                : modo === "login"
                ? "Sign in"
                : modo === "register" ? "Create account" : "Send reset link"}
            </button>

            {/* Switch mode */}
            <button
              type="button"
              disabled={cargando}
              onClick={() => {
                setError("");
                setMensaje("");
                setModo(modo === "login" ? "register" : "login");
              }}
              className="w-full rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3
                text-sm text-white/80 hover:bg-white/[0.06] transition"
            >
              {modo === "login"
                ? "Create a new account"
                : modo === "reset" ? "Back to sign in" : "Already have an account? Sign in"}
            </button>

            {/* Hint */}
            <p className="text-center text-xs text-white/50">
              {modo === "login"
                ? "If you don’t have access, request a registration code."
                : modo === "register" ? "Use your provided access code to register." : "The reset link will be sent to your account email."}
            </p>
          </form>
        </div>

        {/* Footer mini */}
        <p className="mt-6 text-center text-xs text-white/40">
          Bioana · Prototyping Lab Platform
        </p>
      </main>
    </div>
  );
}

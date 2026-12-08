"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { canOperate } from "@/lib/operacional/catalog";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { canAccessCentral } from "@/lib/central/access";
import { useAuth } from "../../src/Context/AuthContext";
import { FiUser, FiBell, FiMenu, FiX, FiChevronDown } from "react-icons/fi";
import {
  collection,
  doc,
  onSnapshot,
  query,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "@/src/firebase/firebaseConfig";
import PushNotificationSetup from "./PushNotificationSetup";
import ParticlesBackground from "../components/ParticlesBackground";

type NotiItem = {
  id: string;
  mensaje: string;
  pedidoId?: string;
  url?: string;
  tipo?: string;
  createdAt?: any;
  leido?: boolean;
  origen: "notifications" | "notifications_admin";
};

function NavigationGroup({
  label,
  mobile,
  children,
}: {
  label: string;
  mobile: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    ref.current?.removeAttribute("open");
  }, [pathname]);

  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) {
        ref.current?.removeAttribute("open");
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && ref.current?.open) {
        ref.current.removeAttribute("open");
        ref.current.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  return (
    <details ref={ref} className={mobile ? "rounded-xl border border-white/10 bg-white/[0.03]" : "relative"}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-3 text-white/80 transition hover:bg-white/[0.07] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 [&::-webkit-details-marker]:hidden">
        {label}
        <FiChevronDown aria-hidden="true" />
      </summary>
      <div
        onClick={() => ref.current?.removeAttribute("open")}
        className={mobile
          ? "grid gap-1 border-t border-white/10 p-2"
          : "absolute left-0 top-full z-50 mt-2 grid w-56 gap-1 rounded-xl border border-white/10 bg-neutral-950 p-2 shadow-2xl"}
      >
        {children}
      </div>
    </details>
  );
}

export default function ClientLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isAdmin, displayName, loading: authLoading } = useAuth();
  const isLoginPage = pathname === "/login";
  const nombreUsuario = displayName || user?.email || "";

  const [userNotis, setUserNotis] = useState<NotiItem[]>([]);
  const [adminNotis, setAdminNotis] = useState<NotiItem[]>([]);
  const [panelAbierto, setPanelAbierto] = useState(false);
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [limpiandoNotis, setLimpiandoNotis] = useState(false);

  const notificaciones = useMemo(() => {
    const base = [...userNotis, ...(isAdmin ? adminNotis : [])];
    return base.sort((a, b) => {
      const ta =
        a.createdAt?.toDate?.() instanceof Date
          ? a.createdAt.toDate().getTime()
          : 0;
      const tb =
        b.createdAt?.toDate?.() instanceof Date
          ? b.createdAt.toDate().getTime()
          : 0;
      return tb - ta;
    });
  }, [userNotis, adminNotis, isAdmin]);

  const unreadCount = notificaciones.filter((n) => !n.leido).length;

  useEffect(() => {
    if (!authLoading && !user && !isLoginPage) {
      const destination = window.location.pathname + window.location.search;
      router.replace(`/login?next=${encodeURIComponent(destination)}`);
    }
  }, [authLoading, isLoginPage, router, user]);

  useEffect(() => {
    if (!user?.email) {
      setUserNotis([]);
      return;
    }

    const qNotiUser = query(
      collection(db, "notifications"),
      where("userEmail", "==", user.email),
    );
    const unsub = onSnapshot(
      qNotiUser,
      (snap) => {
        const arr: NotiItem[] = [];
        snap.forEach((d) => {
          const data = d.data() as any;
          arr.push({
            id: d.id,
            mensaje: data.mensaje || "",
            pedidoId: data.pedidoId,
            url: data.url,
            tipo: data.tipo,
            createdAt: data.createdAt,
            leido: data.leido ?? false,
            origen: "notifications",
          });
        });
        setUserNotis(arr);
      },
      (err) =>
        console.error("Error escuchando notifications de usuario:", err),
    );

    return () => unsub();
  }, [user?.email]);

  useEffect(() => {
    if (!isAdmin) {
      setAdminNotis([]);
      return;
    }

    const qAdmin = query(collection(db, "notifications_admin"));
    const unsub = onSnapshot(
      qAdmin,
      (snap) => {
        const arr: NotiItem[] = [];
        snap.forEach((d) => {
          const data = d.data() as any;
          arr.push({
            id: d.id,
            mensaje: data.mensaje || "",
            pedidoId: data.pedidoId,
            url: data.url,
            tipo: data.tipo,
            createdAt: data.createdAt,
            leido: data.leido ?? false,
            origen: "notifications_admin",
          });
        });
        setAdminNotis(arr);
      },
      (err) =>
        console.error("Error escuchando notifications_admin:", err),
    );

    return () => unsub();
  }, [isAdmin]);

  const marcarTodasLeidas = async () => {
    const pendientes = notificaciones.filter((n) => !n.leido);
    if (pendientes.length === 0) return;

    try {
      await Promise.all(
        pendientes.map((n) => {
          const ref = doc(db, n.origen, n.id);
          return updateDoc(ref, { leido: true });
        }),
      );
    } catch (e) {
      console.error("Error marcando notificaciones como leídas:", e);
    }
  };

  const limpiarNotificaciones = async () => {
    if (!user || notificaciones.length === 0 || limpiandoNotis) return;

    const confirmar = window.confirm(
      "¿Quieres borrar todas las notificaciones? Esta acción no se puede deshacer.",
    );
    if (!confirmar) return;

    setLimpiandoNotis(true);

    try {
      const idToken = await user.getIdToken();
      const response = await fetch("/api/notifications/clear", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          items: notificaciones.map((notificacion) => ({
            id: notificacion.id,
            origen: notificacion.origen,
          })),
        }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data?.error || "No fue posible limpiar las notificaciones");
      }
    } catch (error) {
      console.error("Error limpiando notificaciones:", error);
      window.alert(
        "No fue posible borrar las notificaciones. Inténtalo nuevamente.",
      );
    } finally {
      setLimpiandoNotis(false);
    }
  };

  const togglePanel = () => {
    setMenuAbierto(false);
    setPanelAbierto((prev) => {
      const next = !prev;
      if (!prev && next) marcarTodasLeidas();
      return next;
    });
  };

  const toggleMenu = () => {
    setPanelAbierto(false);
    setMenuAbierto((prev) => !prev);
  };

  const cerrarMenu = () => setMenuAbierto(false);



  const navigation = (mobile: boolean) => {
    const linkClass = "flex min-h-11 items-center rounded-lg px-3 py-2 text-white/80 transition hover:bg-white/[0.07] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400";
    const comingSoonClass = "flex min-h-11 cursor-not-allowed items-center justify-between gap-3 rounded-lg px-3 py-2 text-white/45";
    return (
      <>
        <NavigationGroup label="Prototyping Lab" mobile={mobile}>
          <Link data-tutorial="nav-place-order" href="/hacer-pedido/proyecto" onClick={cerrarMenu} className={linkClass}>Place order</Link>
          <Link data-tutorial="nav-calendar" href="/calendario" onClick={cerrarMenu} className={linkClass}>Record</Link>
          <Link data-tutorial="nav-projects" href="/solicitudes" onClick={cerrarMenu} className={linkClass}>My projects</Link>
          <Link data-tutorial="nav-about" href="/about" onClick={cerrarMenu} className={linkClass}>Information</Link>
          {isAdmin && <Link data-tutorial="nav-quoter" href="/cotizador" onClick={cerrarMenu} className={linkClass}>Quoter</Link>}
          <Link data-tutorial="nav-analytics" href="/analitica" onClick={cerrarMenu} className={linkClass}>Analytics</Link>
        </NavigationGroup>
        <NavigationGroup label="Quality" mobile={mobile}>
          <Link data-tutorial="nav-inspections" href="/inspecciones" onClick={cerrarMenu} className={linkClass}>Inspecciones</Link>
          <span aria-disabled="true" className={comingSoonClass}>DHR <span className="text-[10px]">Próximamente</span></span>
        </NavigationGroup>
        <NavigationGroup label="Inventory" mobile={mobile}>
          <Link href="/inventario?site=B1" onClick={cerrarMenu} className={linkClass}>Inventory B1</Link>
          <Link href="/inventario?site=B2" onClick={cerrarMenu} className={linkClass}>Inventory B2</Link>
        </NavigationGroup>
        {canAccessCentral(user?.email) && <Link href="/central" onClick={cerrarMenu} className={linkClass}>Central</Link>}
        {canOperate(user?.email) && <Link href="/operacional" onClick={cerrarMenu} className={linkClass}>Operational</Link>}
        <Link href="/production" onClick={cerrarMenu} className={linkClass}>Production</Link>
      </>
    );
  };

  if (authLoading || (!user && !isLoginPage)) {
    return (
      <div className="min-h-screen bg-neutral-950 text-white flex items-center justify-center px-6">
        <div className="flex flex-col items-center gap-4 text-center">
          <div
            className="h-10 w-10 animate-spin rounded-full border-2 border-white/15 border-t-emerald-400"
            aria-hidden="true"
          />
          <p className="text-sm text-white/60">
            {authLoading ? "Verificando sesión..." : "Redirigiendo al inicio de sesión..."}
          </p>
        </div>
      </div>
    );
  }

  if (isLoginPage) {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen text-white relative bg-neutral-950 overflow-x-hidden">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-56 -left-56 h-[720px] w-[720px] rounded-full bg-emerald-400/14 blur-3xl" />
        <div className="absolute -top-40 -right-64 h-[760px] w-[760px] rounded-full bg-teal-400/12 blur-3xl" />
        <div className="absolute -bottom-64 left-1/3 h-[760px] w-[760px] rounded-full bg-emerald-500/10 blur-3xl" />
        <div className="absolute inset-0 bg-gradient-to-b from-white/[0.06] via-transparent to-black/55" />
        <div className="absolute inset-0 [background:radial-gradient(ellipse_at_center,transparent_0%,rgba(0,0,0,0.65)_70%,rgba(0,0,0,0.85)_100%)]" />

        <div className="pointer-events-none absolute inset-0 z-0">
          <ParticlesBackground />
        </div>

        <div
          className="absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              "repeating-linear-gradient(0deg, rgba(255,255,255,0.08) 0px, rgba(255,255,255,0.08) 1px, transparent 1px, transparent 3px)",
          }}
        />
      </div>

      <header className="sticky top-0 z-40 border-b border-white/10 bg-black/55 backdrop-blur-xl pt-[env(safe-area-inset-top)]">
        <div className="mx-auto max-w-7xl px-3 sm:px-6 py-3 sm:py-4 flex items-center justify-between gap-2">
          <Link
            href="/"
            onClick={cerrarMenu}
            className="min-w-0 shrink font-semibold tracking-wider text-white/90 hover:text-white transition"
          >
            <span className="hidden sm:inline text-sm">
              BIOANA CENTRAL
            </span>
            <span className="sm:hidden text-[11px] leading-tight whitespace-nowrap">
              BIOANA CENTRAL
            </span>
          </Link>

          <nav aria-label="Navegación principal" className="hidden xl:flex items-center gap-1 text-sm text-white/75">
            {navigation(false)}
          </nav>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {user && (
              <div className="relative">
                <button
                  type="button"
                  onClick={togglePanel}
                  aria-label="Abrir notificaciones"
                  aria-expanded={panelAbierto}
                  className="relative w-11 h-11 sm:w-9 sm:h-9 rounded-2xl border border-white/10 bg-white/[0.04] text-white flex items-center justify-center hover:bg-white/[0.07] active:bg-white/[0.10] transition"
                >
                  <FiBell />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 bg-red-600 text-white text-[9px] font-bold rounded-full px-1.5 py-[1px]">
                      {unreadCount > 9 ? "9+" : unreadCount}
                    </span>
                  )}
                </button>

                {panelAbierto && (
                  <div className="fixed left-3 right-3 top-[calc(4.25rem+env(safe-area-inset-top))] sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-80 rounded-2xl border border-white/10 bg-black/95 sm:bg-black/80 backdrop-blur-xl shadow-2xl z-50 p-3 max-h-[70dvh] sm:max-h-96 overflow-y-auto text-xs">
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-semibold text-sm text-white">
                        Notificaciones
                      </span>
                      <div className="flex items-center gap-1">
                        {notificaciones.length > 0 && (
                          <button
                            type="button"
                            onClick={limpiarNotificaciones}
                            disabled={limpiandoNotis}
                            className="min-h-10 px-2 text-[11px] font-medium text-emerald-300/85 hover:text-emerald-200 disabled:cursor-not-allowed disabled:opacity-50 transition"
                          >
                            {limpiandoNotis ? "Clearing..." : "Clear"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setPanelAbierto(false)}
                          className="min-h-10 px-2 text-[11px] text-white/60 hover:text-white transition"
                        >
                          Cerrar
                        </button>
                      </div>
                    </div>

                    <div className="mb-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
                      <PushNotificationSetup />
                    </div>

                    {notificaciones.length === 0 ? (
                      <p className="text-white/60 text-xs py-2">
                        No tienes notificaciones por el momento.
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {notificaciones.map((n) => {
                          const fecha =
                            n.createdAt?.toDate?.() instanceof Date
                              ? n.createdAt.toDate()
                              : null;

                          const href = n.url
                            ? n.url
                            : n.pedidoId
                              ? `/solicitudes/listado/${n.pedidoId}`
                              : undefined;

                          const contenido = (
                            <div
                              className={`rounded-xl border border-white/10 px-3 py-3 ${
                                n.leido
                                  ? "bg-white/[0.03]"
                                  : "bg-white/[0.06]"
                              }`}
                            >
                              <div className="text-[11px] leading-relaxed text-white/90">
                                {n.mensaje}
                              </div>
                              {fecha && (
                                <div className="text-[10px] text-white/55 mt-1.5">
                                  {fecha.toLocaleDateString()} {" "}
                                  {fecha.toLocaleTimeString([], {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}
                                </div>
                              )}
                            </div>
                          );

                          return (
                            <li key={`${n.origen}-${n.id}`}>
                              {href ? (
                                <Link
                                  href={href}
                                  onClick={() => setPanelAbierto(false)}
                                  className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60"
                                >
                                  {contenido}
                                </Link>
                              ) : (
                                contenido
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )}

            {user && (
              <span className="hidden sm:inline max-w-44 truncate text-xs font-semibold text-white/80">
                {nombreUsuario}
              </span>
            )}

           <div className="relative group">
  <Link
    href={user ? "/cuenta" : "/login"}
    aria-label={user ? "Mi cuenta" : "Iniciar sesión"}
    title={user ? "Mi cuenta" : "Iniciar sesión"}
    onClick={() => {
      setPanelAbierto(false);
      setMenuAbierto(false);
    }}
    className="w-11 h-11 sm:w-9 sm:h-9 rounded-2xl border border-white/10 bg-white/[0.04] text-white flex items-center justify-center hover:bg-white/[0.07] active:bg-white/[0.10] transition"
  >
    <FiUser />
  </Link>

  <div className="absolute right-0 mt-2 hidden group-hover:flex flex-col z-50">
    <div className="bg-black/80 backdrop-blur-xl border border-white/10 text-white text-xs px-3 py-2 rounded-xl shadow-lg pointer-events-none whitespace-nowrap">
      {user ? "Mi cuenta" : "Iniciar sesión"}
    </div>
  </div>
</div>

            <button
              type="button"
              onClick={toggleMenu}
              aria-label={menuAbierto ? "Cerrar menú" : "Abrir menú"}
              aria-expanded={menuAbierto}
              className="xl:hidden w-11 h-11 sm:w-9 sm:h-9 rounded-2xl border border-white/10 bg-white/[0.04] text-white flex items-center justify-center hover:bg-white/[0.07] active:bg-white/[0.10] transition"
            >
              {menuAbierto ? <FiX size={20} /> : <FiMenu size={20} />}
            </button>
          </div>
        </div>

        {menuAbierto && (
          <div className="xl:hidden border-t border-white/10 bg-black/45 px-3 sm:px-4 py-3 sm:py-4">
            <nav aria-label="Navegación móvil" className="grid grid-cols-1 gap-2 text-sm">
              {navigation(true)}
            </nav>

            {user && nombreUsuario && (
              <div className="sm:hidden mt-3 pt-3 border-t border-white/10 text-[11px] text-white/50 truncate">
                Sesión: {nombreUsuario}
              </div>
            )}
          </div>
        )}
      </header>

      <main className="relative z-10 px-0">{children}</main>

      <footer className="relative z-0 text-center text-xs text-white/45 px-4 py-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pointer-events-none">
        © 2025 BIOANA. Todos los derechos reservados.
      </footer>
    </div>
  );
}

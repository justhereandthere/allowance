import "./styles.css";

import React, { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { Landing } from "./pages/Landing.js";

const Give = lazy(() => import("./pages/Give.js"));
const Try = lazy(() => import("./pages/Try.js"));
const Mine = lazy(() => import("./pages/Mine.js"));
const Allowance = lazy(() => import("./pages/Allowance.js"));
const Cover = lazy(() => import("./pages/Cover.js"));

function route() {
  const p = location.pathname.replace(/\/+$/, "") || "/";
  if (p === "/") return <Landing />;
  if (p === "/give") return <Give />;
  if (p === "/try") return <Try />;
  if (p === "/mine") return <Mine />;
  if (p === "/cover") return <Cover />;
  const a = p.match(/^\/a\/(\d{1,9})$/);
  if (a) return <Allowance id={a[1]} />;
  return <Landing notFound />;
}

const root = document.getElementById("root");
if (!root) throw new Error("#root missing");
createRoot(root).render(
  <React.StrictMode>
    <Suspense fallback={<div style={{ minHeight: "100vh" }} />}>{route()}</Suspense>
  </React.StrictMode>,
);

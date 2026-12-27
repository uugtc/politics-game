/// <reference types="vite/client" />
import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";

const root = createRoot(document.getElementById("root")!);
const params = new URLSearchParams(location.search);
if (import.meta.env.DEV && params.get("mode") === "mayor" && params.has("debug") && !params.has("match")) {
  void import("./mayor/MayorDebug").then(({ default: MayorDebug }) =>
    root.render(<React.StrictMode><MayorDebug /></React.StrictMode>));
} else {
  root.render(<React.StrictMode><App /></React.StrictMode>);
}

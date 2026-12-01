import React, { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { Carrot2App } from "./carrot2/Carrot2App.jsx";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <Carrot2App />
  </StrictMode>
);

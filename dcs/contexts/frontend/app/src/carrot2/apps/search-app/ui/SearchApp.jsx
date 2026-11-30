import React from "react";

import "./SearchApp.css";

import { Route, Routes } from "react-router";

import { ResultsScreen } from "./ResultsScreen.jsx";
import { StartScreen } from "./StartScreen.jsx";

// Paths are relative to the path under which the search app is mounted.
export const SearchApp = () => (
  <React.Fragment>
    <div className="SearchApp">
      <Routes>
        <Route path=":source?" element={<StartScreen />} />
        <Route path=":source/:query/:view?" element={<ResultsScreen />} />
      </Routes>
    </div>
  </React.Fragment>
);

import React from "react";

import "./StartScreen.css";

import { Navigate, NavLink, useNavigate, useParams } from "react-router";

import { VscBeaker } from "react-icons/vsc";

import { sources } from "../../../sources.js";
import { clusterViews } from "../../../views.jsx";
import { branding } from "@carrot2/config/branding.jsx";
import { routes } from "../../../routes.js";

import { SearchForm } from "./SearchForm.jsx";

export const StartScreen = () => {
  const { source } = useParams();
  const navigate = useNavigate();

  const runSearch = query => {
    navigate(
      routes.searchResults.buildUrl({
        query: query,
        source: source,
        view: Object.keys(clusterViews[0].views)[0] // start with the first view by default
      })
    );
  };

  const changeSource = newSource => {
    navigate(routes.searchStart.buildUrl({ source: newSource }));
  };

  if (!sources[source]) {
    return (
      <Navigate to={routes.searchStart.buildUrl({ source: "web" })} replace />
    );
  }

  return (
    <main className="StartScreen">
      {branding.createStartPageLogo()}

      <SearchForm
        source={source}
        onSourceChange={changeSource}
        onSubmit={runSearch}
      />

      <div className="slogan">{branding.createSlogan()}</div>

      <div className="WorkbenchHint">
        New! Try{" "}
        <NavLink to={routes.workbench.path}>
          <VscBeaker /> Clustering Workbench
        </NavLink>{" "}
        to process data from local files, Solr, Elasticsearch.
      </div>
    </main>
  );
};

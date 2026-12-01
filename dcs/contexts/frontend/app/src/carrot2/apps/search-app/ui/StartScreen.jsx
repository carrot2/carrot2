import React from "react";

import "./StartScreen.css";

import { Navigate, NavLink, useNavigate, useParams } from "react-router";

import { VscBeaker } from "react-icons/vsc";

import { searchResultStore } from "../../../store/services.js";
import {
  getSearchAppSource,
  getSharedClusterView,
  getSharedQuery,
  isEnteringSearchApp,
  isSearchAppSource,
  isSharedSearchAvailable,
  setSharedSource
} from "../../../store/search-state.js";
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

  // Selecting a source on the start screen also selects it in the workbench.
  const changeSource = newSource => {
    setSharedSource(newSource);
    navigate(routes.searchStart.buildUrl({ source: newSource }));
  };

  if (!isSearchAppSource(source)) {
    const sharedSource = getSearchAppSource();

    // When coming from the workbench with some results on display, continue
    // with the search the workbench is set up for, provided the search app
    // supports its source.
    if (
      isEnteringSearchApp() &&
      !searchResultStore.initial &&
      isSharedSearchAvailable()
    ) {
      const sharedView = getSharedClusterView();
      return (
        <Navigate
          to={routes.searchResults.buildUrl({
            source: sharedSource,
            query: getSharedQuery(),
            view: clusterViews[0].views[sharedView]
              ? sharedView
              : Object.keys(clusterViews[0].views)[0]
          })}
          replace
        />
      );
    }

    return (
      <Navigate
        to={routes.searchStart.buildUrl({ source: sharedSource })}
        replace
      />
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

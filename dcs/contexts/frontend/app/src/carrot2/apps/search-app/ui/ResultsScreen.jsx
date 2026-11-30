import React, { useCallback, useEffect } from "react";

import "./ResultsScreen.css";

import { useLocation, useNavigate } from "react-router";

import { Views } from "@carrotsearch/ui/Views.jsx";
import { Loading } from "@carrotsearch/ui/Loading.jsx";

import { clusterViews, resultsViews } from "../../../views.jsx";

import { clusterStore, searchResultStore } from "../../../store/services.js";

import { routes } from "../../../routes.js";
import { branding } from "@carrot2/config/branding.jsx";
import { sources } from "../../../sources.js";

import { SearchForm } from "./SearchForm.jsx";

const decodeQueryParam = p => {
  return decodeURIComponent(p.replace(/\+/g, " "));
};

export const ResultsScreen = () => {
  // We decode the parameters ourselves, from the raw path, so that the
  // "+" character can be treated as a space.
  const location = useLocation();
  const navigate = useNavigate();
  const params = routes.searchResults.match(location.pathname)?.params || {};

  const source = decodeQueryParam(params.source || "");
  const query = decodeQueryParam(params.query || "");

  const runSearch = useCallback(() => {
    searchResultStore.load(source, sources[source], query);
    document.title =
      query + (query.length > 0 ? " - " : "") + branding.pageTitle;
  }, [source, query]);

  useEffect(() => {
    runSearch();
  }, [source, query, runSearch]);

  const onQueryChange = newQuery => {
    pushNewUrl({
      query: newQuery,
      source: source,
      view: getView()
    });
  };

  const getView = () => {
    let view = params.view;
    if (view) {
      view = decodeURIComponent(view);
    } else {
      // Use the first view by default.
      view = Object.keys(clusterViews[0].views)[0];
    }
    return view;
  };

  const onSourceChange = newSource => {
    pushNewUrl({
      query: query,
      source: newSource,
      view: getView()
    });
  };

  const onViewChange = newView => {
    pushNewUrl({
      query: query,
      source: source,
      view: newView
    });
  };

  const pushNewUrl = newParams => {
    if (
      newParams.query === query &&
      newParams.source === source &&
      newParams.view === getView()
    ) {
      // Nothing changed in the URL, search again.
      runSearch();
    } else {
      navigate(routes.searchResults.buildUrl(newParams));
    }
  };

  return (
    <main className="ResultsScreen">
      {/**
       * The key prop is used to re-create the component on query changes,
       * so that the internal state holding value is thrown away and
       * replaced with the provided initialQuery prop.
       */}
      <SearchForm
        initialQuery={query}
        key={query}
        source={source}
        onSourceChange={onSourceChange}
        onSubmit={onQueryChange}
      />
      <div className="clusters">
        <Views
          activeView={getView()}
          views={clusterViews}
          onViewChange={onViewChange}
        >
          <Loading isLoading={() => clusterStore.loading} />
        </Views>
      </div>
      <div className="docs">
        <Views views={resultsViews} activeView="list" onViewChange={() => {}}>
          <Loading isLoading={() => searchResultStore.loading} />
        </Views>
      </div>
    </main>
  );
};

import { useEffect } from "react";
import { useLocation } from "react-router";
import { runInAction } from "mobx";

import { routes } from "../routes.js";
import { queryStore } from "../apps/workbench/store/query-store.js";
import { workbenchSourceStore } from "../apps/workbench/store/source-store.js";
import { parametersStateStore } from "../apps/workbench/store/parameters-state-store.js";
import { workbenchViewStore } from "../apps/workbench/store/view-store.js";

// The search app and the workbench share one search state: the data source,
// the query, the algorithm and their parameters. The algorithm and parameters
// have always lived in common stores. This module makes the search app use
// the source, query and cluster view stores of the workbench, too.

// Sources available in the search app. The workbench offers more.
const SEARCH_APP_SOURCES = new Set(["web", "pubmed"]);
const DEFAULT_SOURCE = "web";

export const isSearchAppSource = source => SEARCH_APP_SOURCES.has(source);

/**
 * Returns the shared source, if the search app can use it, or the default
 * source otherwise.
 */
export const getSearchAppSource = () =>
  isSearchAppSource(workbenchSourceStore.source)
    ? workbenchSourceStore.source
    : DEFAULT_SOURCE;

/**
 * Tells if the search app can show the search the workbench is set up for.
 */
export const isSharedSearchAvailable = () =>
  isSearchAppSource(workbenchSourceStore.source) && getSharedQuery().length > 0;

export const getSharedQuery = () => (queryStore.query || "").trim();

export const getSharedClusterView = () => workbenchViewStore.clusterView;

export const setSharedClusterView = view => {
  if (workbenchViewStore.clusterView !== view) {
    runInAction(() => {
      workbenchViewStore.clusterView = view;
    });
  }
};

export const setSharedSource = source => {
  if (workbenchSourceStore.source !== source) {
    runInAction(() => {
      workbenchSourceStore.source = source;
    });
  }
};

/**
 * Sets the source and query of the search the search app shows.
 */
export const setSharedSearch = (source, query) => {
  runInAction(() => {
    workbenchSourceStore.source = source;
    queryStore.query = query;
  });
};

/**
 * Tells the workbench that the search app is fetching new results. The search
 * app always uses the current parameters, so there are no pending parameter
 * changes for the workbench to apply.
 */
export const markSharedSearchApplied = () => {
  runInAction(() => {
    parametersStateStore.sourceDirty = false;
    parametersStateStore.algorithmDirty = false;
  });
};

// The path of the application the user was in before the current navigation.
let lastPathname = null;

/**
 * Remembers the current location. Must be rendered once, inside the router.
 */
export const LocationTracker = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    lastPathname = pathname;
  }, [pathname]);
  return null;
};

/**
 * Tells if the current navigation comes from outside of the search app,
 * for example from the workbench. Valid during rendering only, before
 * the location tracker records the new location.
 */
export const isEnteringSearchApp = () =>
  lastPathname !== null && !lastPathname.startsWith(routes.search.path);

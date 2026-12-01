import React from "react";

import "./Carrot2App.css";

import { matchPath, Route, Routes } from "react-router";

import { VscBeaker, VscInfo, VscSearch } from "react-icons/vsc";

import { routes } from "./routes.js";

import { AppContainer, App } from "@carrotsearch/ui/AppContainer.jsx";
import { Backdrop } from "@carrotsearch/ui/backdrop/Backdrop.jsx";

import { SearchApp } from "./apps/search-app/ui/SearchApp.jsx";
import { WorkbenchApp } from "./apps/workbench/ui/WorkbenchApp.jsx";
import { AboutApp } from "./apps/about/AboutApp.jsx";
import { branding } from "@carrot2/config/branding.jsx";
import { LocationTracker } from "./store/search-state.js";

export const Carrot2App = () => {
  const className = location => {
    return matchPath(
      { path: routes.searchStart.path, end: true },
      location.pathname
    )
      ? "WithBackdrop"
      : null;
  };

  return (
    <AppContainer containerClassName={className}>
      {branding.createAppLogo()}

      <>
        <App
          path={routes.search.path}
          title="Web search clustering"
          icon={<VscSearch size="2.2em" />}
          component={SearchApp}
          default={true}
        >
          <p>Clustering of search results from public search engines.</p>
        </App>

        <App
          path={routes.workbench.path}
          title="Clustering workbench"
          icon={<VscBeaker size="2.2em" />}
          component={WorkbenchApp}
        >
          <ul className="WorkbenchLinkPopover">
            <li>clustering data from files, Solr, Elasticsearch</li>
            <li>experimenting with clustering parameters</li>
            <li>exporting results to Excel/OpenOffice</li>
          </ul>
        </App>
      </>

      <>
        <App
          path={routes.about.path}
          title="About this application"
          icon={<VscInfo size="2.2em" />}
          component={AboutApp}
        />
        {branding.createAppInfoNavLink()}
      </>

      <LocationTracker />
      <Routes>
        <Route path={routes.searchStart.path} element={<Backdrop />} />
        <Route path={routes.about.path} element={<Backdrop />} />
        <Route path="*" element={null} />
      </Routes>
    </AppContainer>
  );
};

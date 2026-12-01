import React, { useEffect } from "react";
import { action } from "mobx";

import "./WorkbenchApp.css";

import { observer } from "mobx-react-lite";

import { VscRocket } from "react-icons/vsc";

import { humanizeDuration } from "@carrotsearch/ui/lang/humanize.js";
import { Stats } from "@carrotsearch/ui/Stats.jsx";
import { Views } from "@carrotsearch/ui/Views.jsx";
import { Loading } from "@carrotsearch/ui/Loading.jsx";
import {
  AppMainButton,
  AppWithSidePanel
} from "@carrotsearch/ui/AppWithSidePanel.jsx";
import { Settings } from "@carrotsearch/ui/settings/Settings.jsx";

import { clusterStore, searchResultStore } from "../../../store/services.js";
import { clusterViews, resultsViews } from "../../../views.jsx";
import { sources } from "../../../sources.js";
import { workbenchSourceStore } from "../store/source-store.js";
import { ExportResults } from "./ExportResults.jsx";
import { workbenchViewStore } from "../store/view-store.js";
import { WorkbenchSourceAlgorithm } from "./WorkbenchSourceAlgorithm.jsx";
import {
  debouncedSettingSearchStore,
  parametersStateStore,
  runSearch,
  settings,
  SettingsTools
} from "./WorkbenchSettings.jsx";
import { WorkbenchIntro } from "./WorkbenchWelcome.jsx";

export const WorkbenchLogo = () => {
  return (
    <div className="WorkbenchLogo">
      <span>
        <span>clustering</span>
        <span className="initial">W</span>orkbench
      </span>
    </div>
  );
};

export const ClusterButton = observer(() => {
  useEffect(() => {
    const listener = e => {
      if ((e.keyCode === 13 || e.keyCode === 10) && e.ctrlKey) {
        runSearch();
      }
    };

    window.addEventListener("keypress", listener);
    return () => window.removeEventListener("keypress", listener);
  }, []);

  return (
    <AppMainButton
      intent={
        parametersStateStore.sourceDirty || parametersStateStore.algorithmDirty
          ? "primary"
          : "none"
      }
      icon={<VscRocket />}
      title="Press Ctrl+Enter to perform clustering"
      onClick={runSearch}
      loading={searchResultStore.loading || clusterStore.loading}
    >
      Cluster
    </AppMainButton>
  );
});

const ResultStats = observer(() => {
  const stats = [
    {
      id: "result-count",
      value: searchResultStore.searchResult.documents.length,
      label: "results"
    },
    {
      id: "cluster-count",
      value: clusterStore.clusters.length,
      label: "clusters"
    },
    {
      id: "clustered-docs",
      value: (100.0 * clusterStore.getClusteredDocsRatio()).toFixed(1) + "%",
      label: "clustered docs"
    },
    {
      id: "processing-time",
      value: humanizeDuration(clusterStore.serviceInfo?.clusteringTimeMillis),
      label: "clustering time"
    }
  ];

  return <Stats stats={stats} />;
});

const WorkbenchMain = observer(() => {
  return (
    <>
      <div className="clusters">
        <Views
          activeView={workbenchViewStore.clusterView}
          views={clusterViews}
          onViewChange={action(newView => {
            workbenchViewStore.clusterView = newView;
          })}
        >
          <Loading
            isLoading={() => {
              // Combine the DCS and view-specific loading state.
              // Visualizations take longer to initialize, so in their case
              // the loading state will take longer.
              const view =
                clusterViews[0].views[workbenchViewStore.clusterView];
              return (
                searchResultStore.loading ||
                clusterStore.loading ||
                view.isLoading?.()
              );
            }}
          />
        </Views>
      </div>
      <div className="docs">
        <Views
          views={resultsViews}
          activeView="list"
          onViewChange={() => {}}
          source={sources[workbenchSourceStore.source]}
        >
          <Loading isLoading={() => searchResultStore.loading} />
        </Views>
      </div>
    </>
  );
});

export const WorkbenchApp = observer(() => {
  return (
    <AppWithSidePanel
      className="WorkbenchApp"
      isInitial={searchResultStore.initial}
      welcome={<WorkbenchIntro />}
      logo={<WorkbenchLogo />}
      button={<ClusterButton />}
      sideFixed={
        <>
          <WorkbenchSourceAlgorithm />
          <SettingsTools />
        </>
      }
      sideMain={
        <Settings
          settings={settings}
          defer={true}
          search={debouncedSettingSearchStore.getSearch()}
        />
      }
      stats={<ResultStats />}
      globalActions={<ExportResults />}
      main={<WorkbenchMain />}
    />
  );
});

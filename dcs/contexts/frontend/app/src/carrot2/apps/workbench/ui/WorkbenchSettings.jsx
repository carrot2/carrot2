import React, { useEffect, useRef } from "react";

import debounce from "lodash.debounce";

import { action, autorun, observable, reaction, runInAction } from "mobx";
import { observer } from "mobx-react-lite";

import { Button, InputGroup } from "@blueprintjs/core";

import { VscWand, VscFold, VscDiscard, VscFilter } from "react-icons/vsc";

import { persistentStore } from "@carrotsearch/ui/store/persistent-store.js";
import {
  addAdvancedSettingsVisibility,
  addGroupFolding,
  addSettingsSearch
} from "@carrotsearch/ui/settings/Settings.jsx";

import { sources } from "../../../sources.js";
import { algorithms } from "@carrot2/config/algorithms.js";
import { workbenchSourceStore } from "../store/source-store.js";
import {
  algorithmStore,
  reloadClusters,
  searchResultStore
} from "../../../store/services.js";

import { queryStore } from "../store/query-store.js";
import { parametersStateStore } from "../store/parameters-state-store.js";
import { ExportParameters } from "./ExportParameters.jsx";
import { displayNoneIf } from "@carrotsearch/ui/Optional.jsx";

// Settings of all sources and algorithms, combined. We'll show and hide
// the right settings based on the source and algorithm selection.
export const settings = {
  id: "root",
  settings: [
    { components: sources, type: "source" },
    { components: algorithms, type: "algorithm" }
  ]
    .map(t => {
      return Object.keys(t.components).map(k => {
        const settings = t.components[k].getSettings();
        settings.forEach(s => {
          s.visible = s => {
            switch (t.type) {
              case "source":
                return k === workbenchSourceStore.source;

              case "algorithm":
                return k === algorithmStore.clusteringAlgorithm;

              default:
                return false;
            }
          };
        });
        return settings;
      });
    })
    .flat(2)
};

// Folding state of setting groups.
const { isAllFolded, foldAll, expandAll } = addGroupFolding(
  settings.settings,
  "workbench:settings:folding"
);

// We'll track which parameters have been modified since the last clustering
// and not request documents from the source if only clustering parameters
// have changed.
export { parametersStateStore };

const collectSettings = components => {
  Object.keys(components).forEach(s => {
    const component = components[s];

    // A dummy read just to have this auto effect run on every parameter change.
    let getter;
    component.getSettings().reduce(function collect(acc, sett) {
      if (sett.type === "group") {
        if (!getter) {
          getter = sett.get;
        }
        sett.settings.reduce(collect, []);
      } else {
        if (sett.get || getter) {
          const val = (sett.get || getter)(sett);

          // Read from iterable types too, so that we pick up changes to the
          // contents of the collection and not just an update of the collection reference.
          if (typeof val?.forEach === "function") {
            let cnt = 0;
            val.forEach(v => cnt++);
          }
        }
      }
      return acc;
    }, []);
  });
};

// Monitor setting changes and set the dirty flags. The setting values are read
// in the tracked part of the reaction, so that it runs on every parameter change.
autorun(() => {
  collectSettings(sources);

  // A read to make this effect run also on source change
  const source = workbenchSourceStore.source;
  runInAction(() => {
    parametersStateStore.sourceDirty = !!source || true;
  });
});
autorun(() => {
  collectSettings(algorithms);

  // A read to make this effect run also on algorithm change
  const algorithm = algorithmStore.clusteringAlgorithm;
  runInAction(() => {
    parametersStateStore.algorithmDirty = !!algorithm || true;
  });
});

// Setting tools buttons
export const settingsStateStore = persistentStore("workbench:settings:state", {
  showAdvancedSettings: false,
  showFilters: false,
  search: ""
});

export const debouncedSettingSearchStore = observable({
  search: settingsStateStore.search,
  getSearch: () => {
    return settingsStateStore.showFilters
      ? debouncedSettingSearchStore.search
      : "";
  }
});
const setDebouncedSearch = debounce(
  action(search => {
    debouncedSettingSearchStore.search = search;
  }),
  250
);
reaction(() => settingsStateStore.search, setDebouncedSearch);

const AdvancedSettingsButton = observer(() => {
  return (
    <Button
      icon={<VscWand />}
      title="Show advanced settings"
      size="small"
      variant="minimal"
      active={settingsStateStore.showAdvancedSettings}
      onClick={action(() => {
        settingsStateStore.showAdvancedSettings =
          !settingsStateStore.showAdvancedSettings;
      })}
    />
  );
});
const FoldSettingsButton = observer(() => {
  const allFolded = isAllFolded();
  return (
    <Button
      icon={allFolded ? <VscFold /> : <VscFold />}
      title={`${allFolded ? "Expand" : "Fold"} all setting groups`}
      size="small"
      variant="minimal"
      onClick={() => (allFolded ? expandAll() : foldAll())}
    />
  );
});
const SettingFiltersButton = observer(() => {
  return (
    <Button
      className="SettingFiltersButton"
      icon={<VscFilter />}
      size="small"
      variant="minimal"
      active={settingsStateStore.showFilters}
      onClick={action(() => {
        settingsStateStore.showFilters = !settingsStateStore.showFilters;
      })}
    >
      Filters
    </Button>
  );
});

const SettingFilters = observer(() => {
  const input = useRef();
  useEffect(() => {
    if (settingsStateStore.showFilters) {
      input.current.focus();
    }
  });

  return (
    <div
      className="SettingFilters"
      style={displayNoneIf(!settingsStateStore.showFilters)}
    >
      <InputGroup
        value={settingsStateStore.search}
        onChange={action(e => {
          settingsStateStore.search = e.target.value;
        })}
        placeholder="parameter name"
        inputRef={input}
      />
    </div>
  );
});

export const SettingsTools = () => {
  return (
    <div className="SettingsTools">
      <div className="SettingsToolsButtons">
        <Button
          icon={<VscDiscard />}
          title="Reset all settings to defaults"
          size="small"
          variant="minimal"
          onClick={algorithmStore.getAlgorithmInstance().resetToDefaults}
        />
        <AdvancedSettingsButton />
        <FoldSettingsButton />
        <ExportParameters />
        <SettingFiltersButton />
      </div>

      <SettingFilters />
    </div>
  );
};
addAdvancedSettingsVisibility(
  settings.settings,
  () => settingsStateStore.showAdvancedSettings
);
addSettingsSearch(settings.settings, () =>
  debouncedSettingSearchStore.getSearch()
);

export const runSearch = () => {
  if (parametersStateStore.sourceDirty) {
    searchResultStore.load(
      workbenchSourceStore.source,
      sources[workbenchSourceStore.source],
      queryStore.query
    );
  } else {
    reloadClusters();
  }

  runInAction(() => {
    parametersStateStore.algorithmDirty = false;
    parametersStateStore.sourceDirty = false;
  });
};

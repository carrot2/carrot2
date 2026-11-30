import React from "react";
import { action } from "mobx";

import { observer } from "mobx-react-lite";

import { Switch, NumericInput, FormGroup } from "@blueprintjs/core";

import { persistentStore } from "@carrotsearch/ui/store/persistent-store.js";

export const resultListConfigStore = persistentStore("resultListConfig", {
  showRank: true,
  openInNewTab: true,
  showClusters: true,
  maxCharsPerResult: 400,
  maxResultsPerPage: 50
});

export const ResultListConfig = observer(({ children }) => {
  const store = resultListConfigStore;
  return (
    <>
      <h4>Result list appearance</h4>
      {children}
      <hr />
      <Switch
        label="Show search rank"
        checked={store.showRank}
        onChange={action(e => {
          store.showRank = e.target.checked;
        })}
      />
      <Switch
        label="Show clusters to which results belong"
        checked={store.showClusters}
        onChange={action(e => {
          store.showClusters = e.target.checked;
        })}
      />
      <Switch
        label="Open links in a new tab"
        checked={store.openInNewTab}
        onChange={action(e => {
          store.openInNewTab = e.target.checked;
        })}
      />
      <FormGroup
        inline={true}
        label="Max chars per result"
        labelFor="max-chars-per-result"
      >
        <NumericInput
          id="max-chars-per-result"
          min={0}
          value={store.maxCharsPerResult}
          onValueChange={action(v => {
            store.maxCharsPerResult = v;
          })}
          majorStepSize={200}
          stepSize={50}
          minorStepSize={10}
        />
      </FormGroup>
    </>
  );
});

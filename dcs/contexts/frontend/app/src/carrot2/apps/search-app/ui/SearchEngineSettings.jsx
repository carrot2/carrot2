import "./SearchEngineSettings.css";

import React from "react";

import { observer } from "mobx-react-lite";

import { sources } from "../../../sources.js";

export const SearchEngineSettings = observer(props => {
  const source = sources[props.source];

  return (
    <div className={"SearchEngineSettings"}>
      <h4>{source.label} search options</h4>
      {source.createSourceConfig({ onChange: () => {} })}
    </div>
  );
});

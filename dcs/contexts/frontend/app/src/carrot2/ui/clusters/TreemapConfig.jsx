import "./TreemapConfig.css";
import { action } from "mobx";

import React from "react";
import { RadioGroup, Radio, FormGroup, Switch } from "@blueprintjs/core";

import { observer } from "mobx-react-lite";

export const TreemapConfig = observer(props => {
  const store = props.store;
  return (
    <div className="treemap config">
      <h4>Treemap appearance</h4>
      <FormGroup label="Layout" inline={true}>
        <RadioGroup
          onChange={action(e => {
            store.layout = e.target.value;
          })}
          selectedValue={store.layout}
        >
          <Radio label="Polygonal" value="relaxed" />
          <Radio label="Rectangular" value="squarified" />
        </RadioGroup>
      </FormGroup>
      <FormGroup label="Stacking" inline={true}>
        <RadioGroup
          onChange={action(e => {
            store.stacking = e.target.value;
          })}
          selectedValue={store.stacking}
        >
          <Radio label="Hierarchical" value="hierarchical" />
          <Radio label="Flattened" value="flattened" />
        </RadioGroup>
      </FormGroup>
      <Switch
        label="Include results as leaf nodes"
        checked={store.includeResults}
        onChange={action(e => {
          store.includeResults = e.target.checked;
        })}
      />
    </div>
  );
});

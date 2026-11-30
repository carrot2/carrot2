import React from "react";
import { action } from "mobx";

import { observer } from "mobx-react-lite";
import { Switch } from "@blueprintjs/core";

export const PieChartConfig = observer(props => {
  const store = props.store;
  return (
    <div className="pie-chart config">
      <h4>Pie-chart appearance</h4>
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

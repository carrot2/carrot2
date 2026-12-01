import React from "react";

import "./VisualizationWithList.css";

import classnames from "classnames";

import { observer } from "mobx-react-lite";
import { ClusterList } from "@carrot2/app/ui/clusters/ClusterList.jsx";

const ClusterListView = observer(ClusterList);

export const VisualizationWithList = observer(
  ({ isClusterListVisible, children }) => {
    const listVisible = isClusterListVisible();

    const clusterList = listVisible ? (
      <div>
        <ClusterListView />
      </div>
    ) : null;

    return (
      <div
        className={classnames("VisualizationWithList", {
          ListVisible: listVisible
        })}
      >
        <div>{children}</div>
        {clusterList}
      </div>
    );
  }
);

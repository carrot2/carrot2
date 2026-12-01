import React, { useState, useEffect } from "react";

export function Switcher(props) {
  const panels = props.panels;
  return (
    <>
      {panels.map(p => {
        return (
          <Switch
            key={p.id}
            visible={p.isVisible(props.visible, p)}
            createElement={p.createElement}
          />
        );
      })}
    </>
  );
}

function Switch(props) {
  const [initialized, setInitialized] = useState(false);
  useEffect(() => {
    if (props.visible) {
      setInitialized(true);
    }
  }, [props.visible]);

  if (!initialized) {
    return null;
  }

  return (
    <div
      style={{
        display: props.visible ? "block" : "none",
        position: "relative"
      }}
    >
      {props.createElement(props.visible)}
    </div>
  );
}

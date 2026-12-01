import { observable } from "mobx";

// Tells if the source or algorithm parameters changed since the results
// currently on display were produced.
export const parametersStateStore = observable({
  sourceDirty: false,
  algorithmDirty: false
});

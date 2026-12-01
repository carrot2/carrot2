import { action, autorun, observable, observableShallow, reaction } from "mobx";

import { clusterStore } from "./services.js";

// The sets below hold references to plain cluster and document objects,
// we don't want MobX to convert them to observables, hence shallow sets.
const itemSelectionStore = () => {
  const itemSelectionStore = observable(
    {
      selected: new Set(),
      toggleSelection: function (item, keepSelection) {
        const selected = itemSelectionStore.selected;

        if (!keepSelection) {
          if (selected.size === 1 && selected.has(item)) {
            // See the comment in the clear() method for why
            // we don't use selected.clear() here.
            selected.delete(item);
            return;
          }

          itemSelectionStore.clear();
        }

        if (itemSelectionStore.isSelected(item)) {
          selected.delete(item);
        } else {
          selected.add(item);
        }
      },
      replaceSelection: function (items) {
        const itemSet = new Set(items);
        const selected = itemSelectionStore.selected;

        for (const c of Array.from(selected.values())) {
          if (!itemSet.has(c)) {
            selected.delete(c);
          }
        }
        items.forEach(i => {
          selected.add(i);
        });
      },
      isSelected: function (item) {
        return itemSelectionStore.selected.has(item);
      },
      clear: function () {
        // MobX tracks reads of individual set members, so only the
        // components showing the items removed here will re-render.
        const selected = itemSelectionStore.selected;
        for (const c of Array.from(selected.values())) {
          selected.delete(c);
        }
      }
    },
    {
      selected: observableShallow,
      toggleSelection: action,
      replaceSelection: action,
      clear: action
    }
  );
  return itemSelectionStore;
};

export const clusterSelectionStore = itemSelectionStore();
export const documentSelectionStore = itemSelectionStore();

export const documentVisibilityStore = observable(
  {
    allDocumentsVisible: true,
    visibleDocumentIds: new Set(),
    isVisible: function (document) {
      return documentVisibilityStore.visibleDocumentIds.has(document.__id);
    },
    replaceVisible: function (newVisibleDocumentIdsSet) {
      const visibleDocumentIds = documentVisibilityStore.visibleDocumentIds;

      // A sequence of visibleDocumentIds.clear() and adding documents
      // from the new cluster would do here. Instead, we avoid useless re-rendering
      // when we remove and add documents to the set as appropriate.
      // See the comment in the clear() method of clusterSelectionStore for justification.
      for (const oldDocId of Array.from(visibleDocumentIds)) {
        if (!newVisibleDocumentIdsSet.has(oldDocId)) {
          visibleDocumentIds.delete(oldDocId);
        }
      }

      for (const newDocId of newVisibleDocumentIdsSet) {
        visibleDocumentIds.add(newDocId);
      }

      //
      documentVisibilityStore.allDocumentsVisible =
        visibleDocumentIds.size === 0;
    }
  },
  {
    visibleDocumentIds: observableShallow,
    replaceVisible: action
  }
);

// Recompute the set of visible documents when cluster or document selection changes.
autorun(function () {
  const newVisibleDocuments = new Set();
  addDocumentsFromClusters(clusterSelectionStore.selected, newVisibleDocuments);
  for (let doc of documentSelectionStore.selected) {
    newVisibleDocuments.add(doc.__id);
  }
  documentVisibilityStore.replaceVisible(newVisibleDocuments);

  function addDocumentsFromClusters(clusters, set) {
    if (clusters) {
      for (let cluster of clusters) {
        for (let docId of cluster.documents) {
          set.add(docId);
        }
        addDocumentsFromClusters(cluster.clusters, set);
      }
    }
  }
});

// Clear cluster and document selection when a new set of clusters arrives.
reaction(
  () => clusterStore.clusters,
  () => {
    clusterSelectionStore.clear();
    documentSelectionStore.clear();
  }
);

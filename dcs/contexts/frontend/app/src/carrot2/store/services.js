import { observable, observableRef, reaction, runInAction } from "mobx";

import { defer } from "@carrotsearch/ui/lang/lang.js";
import { equals } from "@carrotsearch/ui/lang/arrays.js";
import { persistentStore } from "@carrotsearch/ui/store/persistent-store.js";
import { errors } from "@carrotsearch/ui/store/errors.js";

import { algorithms } from "@carrot2/config/algorithms.js";

import { fetchClusters } from "../service/dcs.js";
import { createClusteringErrorElement } from "../apps/search-app/ui/ErrorMessage.jsx";
import { collectParameters } from "../service/algorithms/attributes.jsx";
import { triggerClusteringRequested } from "../customizations.js";

const EMPTY_ARRAY = [];
const EMPTY_MAP = new Map();

export const algorithmStore = persistentStore("clusteringAlgorithm", {
  clusteringAlgorithm: undefined,
  getAlgorithmInstance: () => algorithms[algorithmStore.clusteringAlgorithm]
});
if (!algorithms[algorithmStore.clusteringAlgorithm]) {
  runInAction(() => {
    algorithmStore.clusteringAlgorithm = Object.keys(algorithms)[0];
  });
}

// Clusters and documents are plain, immutable objects. We keep references to
// them without making their contents observable; a new clustering result
// replaces the arrays as a whole.
export const clusterStore = observable(
  {
    loading: false,
    clusters: EMPTY_ARRAY,
    documents: EMPTY_ARRAY,
    documentClusters: EMPTY_MAP,
    serviceInfo: null,
    // Returns the clusters the provided document belongs to.
    getDocumentClusters: document =>
      clusterStore.documentClusters.get(document.__id) || EMPTY_ARRAY,
    getClusteredDocsRatio: () => {
      const docSet = clusterStore.clusters.reduce(function collect(
        set,
        cluster
      ) {
        if (cluster.unclustered) {
          return set;
        }
        cluster.documents.forEach(d => set.add(d));
        cluster.clusters.reduce(collect, set);
        return set;
      },
      new Set());

      const docCount = clusterStore.documents.length;
      return docCount > 0 ? docSet.size / docCount : 0;
    }
  },
  {
    clusters: observableRef,
    documents: observableRef,
    documentClusters: observableRef,
    serviceInfo: observableRef
  }
);

export const buildRequestJson = (onlyNonDefault = false, query) => {
  const algorithm = algorithmStore.getAlgorithmInstance();
  const settings = algorithm.getSettings();
  const defaults = algorithm.getDefaults();
  const currentParams = collectParameters(
    settings,
    settings[0].get,
    onlyNonDefault
      ? (setting, value) => {
          const def = defaults[setting.id];
          return !(Array.isArray(value) ? equals(value, def) : value === def);
        }
      : null
  );
  if (query && query.trim().length > 0) {
    algorithm.applyQueryHint(currentParams, query);
  }
  const currentLanguage = algorithm.getLanguage();

  return {
    algorithm: algorithmStore.clusteringAlgorithm,
    language: currentLanguage,
    parameters: currentParams
  };
};

// Requests are not cancelled, but only the response to the most
// recent request is applied to the store.
let lastClusteringRequest = 0;
let lastSearchRequest = 0;

const loadClusters = async function (searchResult) {
  const documents = searchResult.documents;
  const query = searchResult.query;
  const request = ++lastClusteringRequest;

  const setResult = (clusters, documents, serviceInfo) => {
    if (request !== lastClusteringRequest) {
      return;
    }
    runInAction(() => {
      clusterStore.clusters = clusters;
      clusterStore.documents = documents;
      clusterStore.documentClusters = mapDocumentsToClusters(clusters);
      if (serviceInfo !== undefined) {
        clusterStore.serviceInfo = serviceInfo;
      }
      clusterStore.loading = false;
    });
  };

  if (documents.length === 0) {
    setResult(EMPTY_ARRAY, EMPTY_ARRAY);
  } else {
    runInAction(() => {
      clusterStore.loading = true;
    });

    triggerClusteringRequested(searchResult.sourceId, documents.length);

    try {
      const fieldsToCluster = searchResult.source.getFieldsToCluster();

      const requestJson = buildRequestJson(false, query);

      const response = await fetchClusters(
        requestJson,
        documents,
        fieldsToCluster
      );
      setResult(response.clusters, documents, response.serviceInfo);
    } catch (e) {
      try {
        e.bodyParsed = await e.json();
      } catch (ignored) {}
      if (request === lastClusteringRequest) {
        errors.addError(createClusteringErrorElement(e));
      }
      setResult(EMPTY_ARRAY, EMPTY_ARRAY);
    }
  }

  // Builds a map from document identifier to the clusters the document belongs to.
  function mapDocumentsToClusters(clusters) {
    return clusters.reduce(function process(map, cluster) {
      for (let doc of cluster.uniqueDocuments) {
        addToMap(map, doc, cluster);
      }
      return (cluster.clusters || EMPTY_ARRAY).reduce(process, map);

      function addToMap(map, doc, cluster) {
        if (map.has(doc)) {
          map.get(doc).push(cluster);
        } else {
          map.set(doc, [cluster]);
        }
      }
    }, new Map());
  }
};

export const reloadClusters = async () => {
  const searchResult = searchResultStore.searchResult;

  // Call clustering in a clear stack frame to avoid reactivity.
  // Clustering reads from source, algorithm and parameter stores,
  // and if we called it directly, clustering would be called on
  // every change in the stores read during clustering.
  defer(async () => {
    return loadClusters(searchResult);
  });
};

export const searchResultStore = observable(
  {
    loading: false,
    error: false,
    initial: true,
    searchResult: {
      query: "",
      matches: 0,
      documents: EMPTY_ARRAY
    },
    load: async function (sourceId, source, query) {
      const request = ++lastSearchRequest;
      runInAction(() => {
        searchResultStore.loading = true;
        searchResultStore.error = false;
        searchResultStore.initial = false;
      });

      let searchResult;
      let error = false;
      try {
        searchResult = assignDocumentIds(
          await source.source(query),
          sourceId,
          source,
          query
        );
      } catch (e) {
        const errorElement = await source.createError(e);
        if (request === lastSearchRequest) {
          errors.addError(errorElement);
        }
        error = true;
        searchResult = {
          query: query,
          requestedQuery: query,
          sourceId: sourceId,
          matches: 0,
          documents: EMPTY_ARRAY
        };
      }

      if (request !== lastSearchRequest) {
        return;
      }

      runInAction(() => {
        searchResultStore.error = error;
        searchResultStore.searchResult = searchResult;
        searchResultStore.loading = false;
      });
    }
  },
  {
    // The search result is a plain, immutable object.
    searchResult: observableRef
  }
);

function assignDocumentIds(result, sourceId, source, requestedQuery) {
  return {
    ...result,
    sourceId: sourceId,
    source: source,
    // The query as the user typed it: sources may return a modified one.
    requestedQuery: requestedQuery,
    documents: (result.documents || []).map((doc, index) => ({
      ...doc,
      __id: index,
      __rank: 1.0 - index / result.documents.length
    }))
  };
}

// Invoke clustering once search results are available.
reaction(
  () => searchResultStore.searchResult,
  searchResult => {
    loadClusters(searchResult);
  },
  { fireImmediately: true }
);

// When search result is loading, also show that clusters are loading.
reaction(
  () => searchResultStore.loading,
  loading => {
    if (loading) {
      clusterStore.loading = true;
    }
  }
);

export const buildFileName = (fileNameSuffix, extension) => {
  const queryCleaned = searchResultStore.searchResult.query
    .replace(/[\s:]+/g, "_")
    .replace(/[+-\\"'/\\?]+/g, "");
  const source = searchResultStore.searchResult.sourceId;
  return `${source}-${queryCleaned}${
    queryCleaned.length > 0 ? "-" : ""
  }${fileNameSuffix}.${extension}`;
};

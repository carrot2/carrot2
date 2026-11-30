import { etoolsSourceDescriptor } from "./ui/sources/ETools.jsx";
import { pubmedSourceDescriptor } from "./ui/sources/PubMed.jsx";
import { localFileSourceDescriptor } from "./ui/sources/LocalFile.jsx";
import { solrSourceDescriptor } from "./ui/sources/Solr.jsx";
import { esSourceDescriptor } from "./ui/sources/Elasticsearch.jsx";

export const sources = {
  web: etoolsSourceDescriptor,
  pubmed: pubmedSourceDescriptor,
  file: localFileSourceDescriptor,
  solr: solrSourceDescriptor,
  es: esSourceDescriptor
};

export const searchAppSources = {
  web: sources.web,
  pubmed: sources.pubmed
};

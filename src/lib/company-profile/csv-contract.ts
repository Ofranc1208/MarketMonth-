/**
 * CSV v2 contract — public surface (re-exports).
 * Implementation split across csv-contract-core / -build / -parse.
 */
export {
  DISCOVERY_CSV_SCHEMA_VERSION,
  DISCOVERY_CSV_HEADERS,
  serializeDiscoveryCsv,
  artifactHashOfCsv,
  assertDiscoveryCsvHeader,
  assertDiscoveryCsvSchemaVersion,
  assertOfferRowsDisjointFromCatalog,
  assertDiscoveryCsvContract,
  validateDiscoveryCsvRows,
  discoveryCsvEvidenceTypeSchema,
  discoveryCsvConfidenceSchema,
  discoveryCsvRowSchema,
  type DiscoveryCsvRow,
  type DiscoveryCsvContractIssue,
} from "./csv-contract-core";

export {
  buildBrandProfileCsvRows,
  buildEvidenceCsvRows,
  buildSignalCsvRows,
  buildFaqCsvRows,
  buildOfferCsvRows,
  buildCrawlMetaCsvRows,
  buildStrategyCsvRow,
  buildDiscoveryCsvDocument,
} from "./csv-contract-build";

export { parseCompanyCsv } from "./csv-contract-parse";


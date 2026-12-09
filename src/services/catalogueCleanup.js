import { readFileSync } from 'node:fs'

export { isKnownCatalogueAlias } from './catalogueAliases.js'

// Apply catalogue cleanup to old JSON backups using the current schema.
const mergeSql=readFileSync(new URL('../db/mergeCatalogueAliases.sql',import.meta.url),'utf8')
export function mergeCatalogueAliases(db) { db.exec(mergeSql) }

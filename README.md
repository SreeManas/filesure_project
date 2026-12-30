# FileSure company search

Search 600 fictional Indian company records by current name, former name or company identification number (CIN). Filter by state and status, compare registrations and save companies in your browser.

[Open the live search](https://filesureproject.vercel.app)

## Run locally

Use Node.js 24 and npm. Run `npm ci` to install dependencies and `npm run dev` to start Vite. Run `npm test` for the search regression suite and `npm run build` to type-check and build the production site.

## Search behavior

The React app parses `data/companies.csv` and searches in the browser. Each CIN identifies a distinct registration. Relevance comes first, followed by Active status and then CIN for ties.

### Partial typing limitation

The last word can match a literal prefix at any length. A misspelled prefix needs at least five typed letters and allows one edit. A complete word allows one edit from four typed letters and two edits from eight. Two-edit matches are suppressed when an exact name or literal name prefix matches within the selected filters.

As a result, a partially typed query can briefly show no results. For example, `udayan helthcr` returns none, but adding the final `e` in `udayan helthcre` finds five registrations. If this happens, finish typing the word or try fewer words.

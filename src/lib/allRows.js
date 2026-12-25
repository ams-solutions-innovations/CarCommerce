// The database returns at most 1000 rows per request and does not say that it left some out.
const ROWS_PER_REQUEST = 500;

/** Every row of a query. `query` builds it anew for each request and must sort by something unique. */
export async function allRows(query) {
    const rows = [];
    let page;
    do {
        const { data, error } = await query().range(rows.length, rows.length + ROWS_PER_REQUEST - 1);
        if (error) throw error;
        page = data || [];
        rows.push(...page);
    } while (page.length === ROWS_PER_REQUEST);
    return rows;
}

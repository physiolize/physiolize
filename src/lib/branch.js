// الفرع المختار على الجهاز ده. من غير اختيار (أو مركز بفرع واحد): كل حاجة زي ما هي.
let current = null;
export const setBranch = (id) => { current = id || null; };
export const currentBranch = () => current;
/** سطر من غير فرع بيبان في كل الفروع، عشان القديم ما يختفيش. */
export const inBranch = (row) => !current || !row?.branch_id || row.branch_id === current;
export const BRANCHED = new Set(['patients', 'appointments', 'invoices', 'expenses', 'inventory_items', 'revenue_entries', 'resources']);

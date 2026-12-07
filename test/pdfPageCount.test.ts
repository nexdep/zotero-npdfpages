import { assert } from "chai";
import {
  clearPDFPageCounts,
  getItemPDFPageCount,
  getSortablePDFPageCount,
  isPageCountRelevantEvent,
  pageCountMapsEqual,
  refreshPDFPageCounts,
} from "../src/modules/pdfPageCount";

describe("PDF page count helpers", function () {
  beforeEach(function () {
    clearPDFPageCounts();
  });

  it("should default missing and uncached items to zero", function () {
    assert.equal(getItemPDFPageCount(null), 0);
    assert.equal(getItemPDFPageCount({ id: 123 }), 0);
  });

  it("should pad sortable values for numeric sorting", function () {
    assert.equal(getSortablePDFPageCount({ id: 123 }), "0000000000");
  });

  it("should load page counts from Zotero DB array-like rows", async function () {
    const originalQueryAsync = Zotero.DB.queryAsync;
    let queriedSQL = "";
    const rows = {
      0: { itemID: 123, pages: 42 },
      1: { itemID: "456", pages: "7" },
      length: 2,
    } as ArrayLike<{ itemID: number | string; pages: number | string }>;

    Zotero.DB.queryAsync = (async (sql) => {
      queriedSQL = sql;
      return rows as unknown as Awaited<
        ReturnType<typeof Zotero.DB.queryAsync>
      >;
    }) as typeof Zotero.DB.queryAsync;

    try {
      await refreshPDFPageCounts();
    } finally {
      Zotero.DB.queryAsync = originalQueryAsync;
    }

    assert.match(queriedSQL, /^SELECT\b/);
    assert.equal(getItemPDFPageCount({ id: 123 }), 42);
    assert.equal(getItemPDFPageCount({ id: 456 }), 7);
  });

  it("should compare page count maps by content", function () {
    assert.isTrue(pageCountMapsEqual(new Map([[1, 2]]), new Map([[1, 2]])));
    assert.isFalse(pageCountMapsEqual(new Map([[1, 2]]), new Map([[1, 3]])));
    assert.isFalse(pageCountMapsEqual(new Map([[1, 2]]), new Map()));
  });

  it("should report whether a reload changed any count", async function () {
    const originalQueryAsync = Zotero.DB.queryAsync;
    const rows = { 0: { itemID: 1, pages: 5 }, length: 1 };
    Zotero.DB.queryAsync = (async () =>
      rows as unknown as Awaited<
        ReturnType<typeof Zotero.DB.queryAsync>
      >) as typeof Zotero.DB.queryAsync;

    try {
      assert.isTrue(await refreshPDFPageCounts());
      assert.isFalse(await refreshPDFPageCounts());
    } finally {
      Zotero.DB.queryAsync = originalQueryAsync;
    }
  });

  it("should ignore note and annotation events", function () {
    const originalGet = Zotero.Items.get;
    const fakeItem = (kind: "note" | "annotation" | "regular") => ({
      isNote: () => kind === "note",
      isAnnotation: () => kind === "annotation",
    });
    const items: Record<number, unknown> = {
      1: fakeItem("note"),
      2: fakeItem("annotation"),
      3: fakeItem("regular"),
    };
    Zotero.Items.get = ((id: number) =>
      items[id] ?? false) as unknown as typeof Zotero.Items.get;

    try {
      assert.isFalse(isPageCountRelevantEvent("modify", "item", [1]));
      assert.isFalse(isPageCountRelevantEvent("modify", "item", [1, 2]));
      assert.isTrue(isPageCountRelevantEvent("modify", "item", [1, 3]));
      assert.isTrue(isPageCountRelevantEvent("delete", "item", [1]));
      assert.isFalse(isPageCountRelevantEvent("select", "item", [3]));
      assert.isFalse(isPageCountRelevantEvent("modify", "collection", [3]));
    } finally {
      Zotero.Items.get = originalGet;
    }
  });
});

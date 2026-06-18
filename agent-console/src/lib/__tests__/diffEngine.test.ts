import { describe, it, expect } from "vitest";
import { computeDiff } from "../diffEngine";

describe("diffEngine computeDiff", () => {
  it("should return unchanged for identical values", () => {
    expect(computeDiff(5, 5)).toEqual({ status: "unchanged", value: 5 });
    expect(computeDiff("test", "test")).toEqual({ status: "unchanged", value: "test" });
    expect(computeDiff({ a: 1 }, { a: 1 })).toEqual({ status: "unchanged", value: { a: 1 } });
  });

  it("should identify primitive changes", () => {
    expect(computeDiff(5, 10)).toEqual({ status: "changed", oldValue: 5, value: 10 });
    expect(computeDiff("hello", "world")).toEqual({ status: "changed", oldValue: "hello", value: "world" });
  });

  it("should handle object property additions and removals", () => {
    const oldObj = { a: 1, b: 2 };
    const newObj = { b: 2, c: 3 };

    const diff = computeDiff(oldObj, newObj);
    expect(diff.status).toBe("nested");
    expect(diff.children).toBeDefined();

    expect(diff.children!.a).toEqual({ status: "removed", oldValue: 1 });
    expect(diff.children!.b).toEqual({ status: "unchanged", value: 2 });
    expect(diff.children!.c).toEqual({ status: "added", value: 3 });
  });

  it("should recursively diff nested objects", () => {
    const oldObj = { nested: { count: 1, name: "old" } };
    const newObj = { nested: { count: 2, name: "old" } };

    const diff = computeDiff(oldObj, newObj);
    expect(diff.status).toBe("nested");
    
    const nested = diff.children!.nested;
    expect(nested.status).toBe("nested");
    expect(nested.children!.count).toEqual({ status: "changed", oldValue: 1, value: 2 });
    expect(nested.children!.name).toEqual({ status: "unchanged", value: "old" });
  });

  it("should recursively diff arrays by index", () => {
    const oldArr = [1, { val: "old" }];
    const newArr = [1, { val: "new" }, 3];

    const diff = computeDiff(oldArr, newArr);
    expect(diff.status).toBe("nested");
    expect(diff.children!["0"]).toEqual({ status: "unchanged", value: 1 });
    expect(diff.children!["2"]).toEqual({ status: "added", value: 3 });
  });

  it("should process large context objects (500KB+) efficiently without freezing", () => {
    // Generate a ~500KB object
    const oldObj: Record<string, unknown> = {};
    const newObj: Record<string, unknown> = {};
    for (let i = 0; i < 2000; i++) {
      oldObj[`key_${i}`] = {
        id: i,
        name: `item_${i}`,
        tags: ["a", "b", "c"],
        nested: { count: i, active: true },
      };
      newObj[`key_${i}`] = {
        id: i,
        name: `item_${i}`,
        tags: ["a", "b", "c"],
        nested: { count: i, active: i % 100 !== 0 }, // change a few values
      };
    }
    
    // Add some new items and delete some items
    for (let i = 2000; i < 2100; i++) {
      newObj[`key_${i}`] = { id: i, name: `new_${i}` };
    }
    for (let i = 0; i < 100; i++) {
      delete oldObj[`key_${i}`];
    }

    const start = Date.now();
    const diff = computeDiff(oldObj, newObj);
    const duration = Date.now() - start;

    expect(diff.status).toBe("nested");
    expect(duration).toBeLessThan(100); // Should be very fast (< 100ms)
    
    // Validate some nodes
    expect(diff.children!["key_101"].status).toBe("unchanged");
    expect(diff.children!["key_200"].status).toBe("nested"); // since nested.active changed (200 is div by 100)
    expect(diff.children!["key_50"].status).toBe("added");
  });
});


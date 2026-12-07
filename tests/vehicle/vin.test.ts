import { describe, expect, test, vi } from "vitest";
import { decodeVin, InvalidVinError, isValidVin } from "../../src/vehicle/vin.js";
import { fakeFetch } from "../helpers.js";

describe("isValidVin", () => {
  test("accepts a real-format VIN", () => expect(isValidVin("JTDBT923X71012345")).toBe(true));
  test("rejects 16 characters", () => expect(isValidVin("JTDBT923X7101234")).toBe(false));
  test("rejects I, O, Q", () => expect(isValidVin("JTDBT923O71012345")).toBe(false));
  test("lowercase and spaces are normalised", () => expect(isValidVin(" jtdbt923x71012345 ")).toBe(true));
});

describe("decodeVin", () => {
  test("malformed VIN throws before any fetch", async () => {
    const fetchFn = vi.fn();
    await expect(decodeVin("ABC", fetchFn as unknown as typeof fetch)).rejects.toThrow(InvalidVinError);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  test("decodes year/make/model/engine from vPIC", async () => {
    const fetchFn = fakeFetch({
      Results: [{ ModelYear: "2010", Make: "TOYOTA", Model: "Yaris", DisplacementL: "1.5", EngineCylinders: "4", ErrorCode: "0" }],
    });
    expect(await decodeVin("JTDBT923X71012345", fetchFn)).toEqual({ year: 2010, make: "TOYOTA", model: "Yaris", engine: "1.5L 4-cyl" });
    expect(fetchFn.mock.calls[0][0]).toBe(
      "https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/JTDBT923X71012345?format=json",
    );
  });

  test("normalises the VIN before calling vPIC", async () => {
    const fetchFn = fakeFetch({ Results: [{ ModelYear: "2010", Make: "TOYOTA", Model: "Yaris", ErrorCode: "0" }] });
    await decodeVin(" jtdbt923x71012345 ", fetchFn);
    expect(fetchFn.mock.calls[0][0]).toContain("/JTDBT923X71012345?");
  });

  test("engine is null when displacement or cylinders are missing", async () => {
    const fetchFn = fakeFetch({ Results: [{ ModelYear: "2010", Make: "TOYOTA", Model: "Yaris", DisplacementL: "", EngineCylinders: "4" }] });
    expect((await decodeVin("JTDBT923X71012345", fetchFn))?.engine).toBeNull();
  });

  test("returns null when vPIC has no make or year", async () => {
    const fetchFn = fakeFetch({ Results: [{ ModelYear: "", Make: "", Model: "", ErrorCode: "8" }] });
    expect(await decodeVin("JTDBT923X71012345", fetchFn)).toBeNull();
  });

  test("returns null when vPIC is unreachable", async () => {
    const fetchFn = vi.fn().mockRejectedValue(new Error("offline")) as unknown as typeof fetch;
    expect(await decodeVin("JTDBT923X71012345", fetchFn)).toBeNull();
  });
});

import { expect, test, vi } from "vitest";
import { fetchRecalls } from "../../src/vehicle/recalls.js";
import { fakeFetch } from "../helpers.js";

const yaris = { year: 2010, make: "TOYOTA", model: "Yaris" };

test("maps NHTSA recall results", async () => {
  const fetchFn = fakeFetch({
    results: [{ NHTSACampaignNumber: "10V017000", Component: "ACCELERATOR PEDAL", Summary: "Pedal may stick." }],
  });
  expect(await fetchRecalls(yaris, fetchFn)).toEqual([
    { campaign: "10V017000", component: "ACCELERATOR PEDAL", summary: "Pedal may stick." },
  ]);
  expect(fetchFn.mock.calls[0][0]).toBe(
    "https://api.nhtsa.gov/recalls/recallsByVehicle?make=TOYOTA&model=Yaris&modelYear=2010",
  );
});

test("encodes models with spaces", async () => {
  const fetchFn = fakeFetch({ results: [] });
  await fetchRecalls({ year: 2012, make: "FORD", model: "F-150 Super Duty" }, fetchFn);
  expect(fetchFn.mock.calls[0][0]).toContain("model=F-150+Super+Duty");
});

test("network failure gives an empty list", async () => {
  const fetchFn = vi.fn().mockRejectedValue(new Error("offline")) as unknown as typeof fetch;
  expect(await fetchRecalls(yaris, fetchFn)).toEqual([]);
});

test("HTTP 500 gives an empty list", async () => {
  expect(await fetchRecalls(yaris, fakeFetch({}, { ok: false, status: 500 }))).toEqual([]);
});

test("missing results field gives an empty list", async () => {
  expect(await fetchRecalls(yaris, fakeFetch({ Count: 0 }))).toEqual([]);
});

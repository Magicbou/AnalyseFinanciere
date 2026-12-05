export type EcbFxObservationStatus =
  | "ok"
  | "source_unavailable"
  | "no_observation"
  | "unrecognized_format"
  | "invalid_observation"
  | "stale";

export type EcbFxObservation = {
  currency: string;
  rate: number | null;
  observationDate: string | null;
  status: EcbFxObservationStatus;
};

/**
 * Fetches one ECB reference rate with a bounded wait. A slow or unavailable
 * upstream must not hold the complete FX endpoint open indefinitely.
 */
export async function fetchEcbFxObservation(
  currency: string,
  retrievedAt: string,
  fetcher: typeof fetch = fetch,
  timeoutMs = 8_000
): Promise<EcbFxObservation> {
  const normalizedCurrency = currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(normalizedCurrency)) {
    return { currency: normalizedCurrency, rate: null, observationDate: null, status: "invalid_observation" };
  }

  const url = new URL(`https://data-api.ecb.europa.eu/service/data/EXR/D.${normalizedCurrency}.EUR.SP00.A`);
  url.searchParams.set("format", "csvdata");
  url.searchParams.set("lastNObservations", "1");

  try {
    const response = await fetcher(url, {
      headers: { Accept: "text/csv" },
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!response.ok) {
      return { currency: normalizedCurrency, rate: null, observationDate: null, status: "source_unavailable" };
    }

    const csv = await response.text();
    const lines = csv.trim().split(/\r?\n/);
    if (lines.length < 2) {
      return { currency: normalizedCurrency, rate: null, observationDate: null, status: "no_observation" };
    }

    const headers = lines[0].split(",");
    const dateIndex = headers.indexOf("TIME_PERIOD");
    const valueIndex = headers.indexOf("OBS_VALUE");
    if (dateIndex < 0 || valueIndex < 0) {
      return { currency: normalizedCurrency, rate: null, observationDate: null, status: "unrecognized_format" };
    }

    const row = lines.slice(1).reverse().find(line => line.trim().length > 0);
    if (!row) {
      return { currency: normalizedCurrency, rate: null, observationDate: null, status: "no_observation" };
    }

    const fields = row.split(",");
    const observationDate = fields[dateIndex];
    const parsed = Number(fields[valueIndex]);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(observationDate || "") || !Number.isFinite(parsed) || parsed <= 0) {
      return { currency: normalizedCurrency, rate: null, observationDate: null, status: "invalid_observation" };
    }

    const observationTime = Date.parse(`${observationDate}T00:00:00.000Z`);
    const retrievedTime = Date.parse(retrievedAt);
    if (!Number.isFinite(retrievedTime) || !Number.isFinite(observationTime)
      || new Date(observationTime).toISOString().slice(0, 10) !== observationDate) {
      return { currency: normalizedCurrency, rate: null, observationDate, status: "invalid_observation" };
    }
    const retrievalDate = new Date(retrievedTime).toISOString().slice(0, 10);
    const ageDays = (Date.parse(`${retrievalDate}T00:00:00.000Z`) - observationTime) / 86_400_000;
    if (ageDays < 0 || ageDays > 7) {
      return { currency: normalizedCurrency, rate: null, observationDate, status: "stale" };
    }
    return { currency: normalizedCurrency, rate: parsed, observationDate, status: "ok" };
  } catch {
    return { currency: normalizedCurrency, rate: null, observationDate: null, status: "source_unavailable" };
  }
}

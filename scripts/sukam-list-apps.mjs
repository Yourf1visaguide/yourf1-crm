// Lists your Sukam IVR apps (short id, name, numbers).
// NOTE: the CRM's "Sukam App GUID" is the app's LONG id (UUID, "aguid" in call logs), not the
// short id printed here: Sukam's calls API only accepts the UUID. Find the UUID in Sukam's call
// log ("aguid"), or in the CRM's Settings → Integrations → Inbound events after a test call.
//
// Usage (PowerShell). The key is only kept in this terminal session, not saved anywhere:
//   $env:SUKAM_API_KEY="<your api key>"; node scripts/sukam-list-apps.mjs; Remove-Item Env:SUKAM_API_KEY
//
// Optional: SUKAM_API_HOST (default mycalls2.sukamapps.com).
const apiKey = process.env.SUKAM_API_KEY?.trim();
if (!apiKey) {
  console.error("Set SUKAM_API_KEY first (see the usage line at the top of this file).");
  process.exit(1);
}

const host = ["mycalls2.sukamapps.com", "mycalls.sukamapps.com"].includes(process.env.SUKAM_API_HOST ?? "")
  ? process.env.SUKAM_API_HOST
  : "mycalls2.sukamapps.com";

for (let page = 1; page <= 20; page += 1) {
  // Key in a header (not the URL) so it does not end up in logs.
  const response = await fetch(`https://${host}/api/v1/app/list?pg=${page}&pageNo=${page}`, {
    headers: { "X-APIKey": apiKey, Accept: "application/json" },
  });
  if (!response.ok) {
    console.error(`Sukam responded ${response.status}. Check the API key and host.`);
    process.exit(1);
  }

  const body = await response.json();
  const apps = Array.isArray(body?.data) ? body.data : [];
  for (const app of apps) {
    console.log(`Short id: ${app.guid}   Name: ${app.name}   Virtual number (customers dial): ${app["number.virtual"] ?? "-"}   Physical: ${app["number.physical"] ?? "-"}`);
  }

  if (page >= (body?.page?.totalPages ?? 1)) break;
}

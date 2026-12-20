/**
 * Whether a request reached us from a hosting or proxy-selling network.
 *
 * People browse from home, mobile and office networks. A browser that runs the
 * tracker from a cloud provider's address space is a crawler rendering the
 * page, so its events are not visits. Consumer VPN carriers are left out on
 * purpose: a person on a VPN is still a person.
 */

type NetworkRequest = Request & {
  cf?: { asn?: unknown; asOrganization?: unknown };
};

export type RequestNetwork = { asn: number | null; organization: string };

/** The network Cloudflare attributed the request to; empty when it gave none. */
export function requestNetwork(request: Request | null | undefined): RequestNetwork {
  const cf = (request as NetworkRequest | null | undefined)?.cf;
  const asn = typeof cf?.asn === "number" && Number.isInteger(cf.asn) ? cf.asn : null;
  const organization =
    typeof cf?.asOrganization === "string" ? cf.asOrganization.slice(0, 120) : "";
  return { asn, organization };
}

// Cloud and hosting providers whose address space carries servers, not people.
const DATA_CENTRE_ASNS = new Set([
  132203, // Tencent Cloud
  45090, // Tencent
  45102, // Alibaba Cloud
  37963, // Alibaba
  136907, // Huawei Cloud
  55990, // Huawei Cloud
  16509, // Amazon
  14618, // Amazon
  396982, // Google Cloud
  8075, // Microsoft
  14061, // DigitalOcean
  16276, // OVH
  24940, // Hetzner
  63949, // Akamai Connected Cloud (Linode)
  20473, // Vultr
  31898, // Oracle Cloud
  51167, // Contabo
  12876, // Scaleway
]);

// The same providers by name, for their other networks, and the proxy sellers
// seen running the tracker.
const DATA_CENTRE_ORGANIZATION =
  /\b(tencent|alibaba|aliyun|huawei clouds?|amazon|google cloud|microsoft|digitalocean|ovh|hetzner|linode|akamai connected cloud|vultr|constant company|oracle|contabo|leaseweb|scaleway|hostroyale|code200|sprious|blazing seo|trafficforce|logicweb|egihosting|fdcservers|colocrossing|racknerd)\b/i;

export function isDataCentreNetwork(network: RequestNetwork): boolean {
  if (network.asn !== null && DATA_CENTRE_ASNS.has(network.asn)) return true;
  return DATA_CENTRE_ORGANIZATION.test(network.organization);
}

/** The analytics site an event body names, or null when it names none. */
export function analyticsEventSite(body: string): string | null {
  try {
    const site = (JSON.parse(body) as { payload?: { website?: unknown } } | null)?.payload?.website;
    return typeof site === "string" ? site : null;
  } catch {
    return null;
  }
}

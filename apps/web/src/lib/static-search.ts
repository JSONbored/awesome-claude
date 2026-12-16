// Static hosting ignores query strings. Run in the document head, before the
// default list paints. Do not mutate React's HTML or interpolate URL values.
// If scripts are blocked the static directory stays usable. If the route
// bundle fails, reveal it again instead of leaving a permanent loading state.
export function staticSearchScript(defaults: Record<string, string>) {
  const keys = JSON.stringify(Object.keys(defaults));
  return {
    children: `(function(){
    var query = new URLSearchParams(location.search);
    if (!${keys}.some(function(key){return query.get(key)})) return;
    if (!("adoptedStyleSheets" in document)) return;
    var sheet = new CSSStyleSheet();
    sheet.replaceSync("[data-static-search] > :not([data-search-loading]){display:none!important}[data-static-search] > [data-search-loading]{display:block!important;min-height:100vh}");
    document.adoptedStyleSheets = document.adoptedStyleSheets.concat(sheet);
    setTimeout(function(){sheet.replaceSync("")}, 10000);
  })();`,
  };
}

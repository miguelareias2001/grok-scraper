/**
 * Normalise Grok's internal modelResponse into this API's response shape
 * @param {Object} modelResponse - The modelResponse object from Grok
 * @param {Object} extracted - Data extracted from the page (html, markdown)
 * @returns {Object} Normalised result
 */
export function toApiResponse(modelResponse, extracted = {}) {
  if (!modelResponse) {
    throw new Error('modelResponse is required');
  }

  let searchQueries = [];
  if (Array.isArray(modelResponse.query)) {
    searchQueries = modelResponse.query;
  } else if (typeof modelResponse.query === 'string' && modelResponse.query) {
    searchQueries = [modelResponse.query];
  }

  return {
    success: true,
    result: {
      text: modelResponse.message || '',

      sources: (modelResponse.webSearchResults || []).map((result, index) => ({
        position: index + 1,
        url: result.url || '',
        label: result.siteName || result.title || 'Unknown',
        description: result.description || result.preview || ''
      })),

      html: extracted.html || '',
      markdown: extracted.markdown || modelResponse.message || '',

      searchQueries,
      model: modelResponse.model || 'grok-2'
    }
  };
}

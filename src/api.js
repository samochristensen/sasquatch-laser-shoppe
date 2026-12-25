const service = import.meta.env.VITE_SHOP_SERVICE || '.'

export async function api(path, key, method = 'GET', body) {
  const headers = {}
  if (key) headers.Authorization = 'Bearer ' + key
  if (body) headers['Content-Type'] = 'application/json'
  const response = await fetch(service + '/api/' + path, {
    headers, method, body: JSON.stringify(body), cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
  }).catch(() => null)
  if (!response?.headers.get('Content-Type')?.includes('application/json')) {
    throw new Error('The design service is unavailable. Please try again later.')
  }
  const data = await response.json()
  if (!response.ok) throw Object.assign(new Error(data.error), { status: response.status })
  return data
}

function openStudio() {
  return chrome.tabs.create({ url: chrome.runtime.getURL('index.html#gpx') })
}

chrome.action.onClicked.addListener(openStudio)

// The popup is a static shell until the leak check lands; it only shows
// the version from the manifest so the two can never disagree.
document.getElementById('version').textContent = 'v' + chrome.runtime.getManifest().version;

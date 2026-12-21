import { browserStorage } from './browserStorage.js';

// Pure-static client-side workspace storage backed by IndexedDB.
// All document operations stay 100% local in the user's browser;
// optional cloud synchronization is handled directly with the user's Google Drive.
export const workspaceApi = {
  getTree() {
    return browserStorage.getTree();
  },
  readFile(filePath) {
    return browserStorage.readFile(filePath);
  },
  saveFile(filePath, content) {
    return browserStorage.saveFile(filePath, content);
  },
  createFile(filePath, content = '') {
    return browserStorage.createFile(filePath, content);
  },
  createFolder(folderPath) {
    return browserStorage.createFolder(folderPath);
  },
  renameEntry(oldPath, newPath) {
    return browserStorage.renameEntry(oldPath, newPath);
  },
  deleteEntry(targetPath) {
    return browserStorage.deleteEntry(targetPath);
  },
  search(query) {
    return browserStorage.search(query);
  }
};

export type BmcKycFormData = Record<string, string>;

export type BmcKycDraft = {
  form: BmcKycFormData;
  documents: Record<string, { path: string; name: string; type: string }>;
  files: Record<string, File>;
  savedAt: number;
};

const DB_NAME = 'bridgefort-bmc-kyc';
const STORE_NAME = 'drafts';
const DB_VERSION = 1;

function openDraftDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('This browser does not support secure local draft storage.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: 'userId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open local draft storage.'));
  });
}

export async function saveBmcKycDraft(userId: string, draft: BmcKycDraft): Promise<void> {
  const database = await openDraftDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite');
      transaction.objectStore(STORE_NAME).put({ userId, ...draft });
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error('Could not save your KYC draft.'));
      transaction.onabort = () => reject(transaction.error || new Error('KYC draft saving was interrupted.'));
    });
  } finally {
    database.close();
  }
}

export async function loadBmcKycDraft(userId: string): Promise<BmcKycDraft | null> {
  const database = await openDraftDatabase();
  try {
    return await new Promise<BmcKycDraft | null>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readonly');
      const request = transaction.objectStore(STORE_NAME).get(userId);
      request.onsuccess = () => {
        const record = request.result;
        if (!record) { resolve(null); return; }
        resolve({
          form: record.form || {},
          documents: record.documents || {},
          files: record.files || {},
          savedAt: record.savedAt || 0,
        });
      };
      request.onerror = () => reject(request.error || new Error('Could not restore your KYC draft.'));
    });
  } finally {
    database.close();
  }
}

export async function clearBmcKycDraft(userId: string): Promise<void> {
  const database = await openDraftDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite');
      transaction.objectStore(STORE_NAME).delete(userId);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error('Could not clear the saved KYC draft.'));
    });
  } finally {
    database.close();
  }
}

export const FIRESTORE_RULES_TEMPLATE = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    function isOwner(uid) {
      return request.auth != null && request.auth.uid == uid;
    }

    // Player identity, progression, settings, saves, and world metadata
    // All records are strictly scoped to the authenticated owner UID.
    match /players/{uid} {
      allow read, write: if isOwner(uid);

      match /saves/{slot} {
        allow read, write: if isOwner(uid)
          && request.resource.data.version is int
          && request.resource.data.activatedBeacons is list
          && request.resource.data.discoveredCells is list;
      }

      match /worlds/{worldId} {
        allow read, write: if isOwner(uid)
          && request.resource.data.matrixSize == 65;
      }

      match /settings/{docId} {
        allow read, write: if isOwner(uid);
      }

      match /diagnostics/{docId} {
        allow read, write: if isOwner(uid);
      }

      match /sessions/{sessionId} {
        allow read, write: if isOwner(uid);
      }
    }

    // Default deny for everything else
    match /{document=**} {
      allow read, write: if false;
    }
  }
}`;

export const STORAGE_RULES_TEMPLATE = `rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /players/{uid}/{allPaths=**} {
      allow read: if request.auth != null && request.auth.uid == uid;
      allow write: if request.auth != null
        && request.auth.uid == uid
        && request.resource.size < 5 * 1024 * 1024;
    }
    match /{allPaths=**} {
      allow read, write: if false;
    }
  }
}`;

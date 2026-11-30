import { Notice } from './Notice';

export function NoAccess() {
  return <Notice tone="warning">You have no access to this page.</Notice>;
}

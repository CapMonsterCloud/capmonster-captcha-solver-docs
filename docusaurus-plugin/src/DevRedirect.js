import React from 'react';
import { Redirect, useLocation } from '@docusaurus/router';
import { usePluginData } from '@docusaurus/useGlobalData';

export default function DevRedirect() {
  const { pathname, search, hash } = useLocation();
  const redirects = usePluginData('dev-redirects');
  const target = redirects[pathname] || redirects[pathname.replace(/\/?$/, '/')];
  return <Redirect to={{ pathname: target, search, hash }} />;
}

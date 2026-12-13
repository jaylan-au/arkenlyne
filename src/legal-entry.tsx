import { h, render } from 'preact';

import './style.scss';
import { appConfig } from './app-config';
import { applyUiTheme, loadUiTheme } from './ui/theme';
import { LegalPage } from './ui/legal-page';

applyUiTheme(loadUiTheme());
document.body.classList.add('standalone-legal-page');

const appRoot = document.getElementById('app');
if (!appRoot) {
    throw new Error('Legal page root element "#app" was not found.');
}

render(
    <LegalPage
        licenseText={appConfig.legal.licenseText}
        privacyPolicyText={appConfig.legal.privacyPolicyText}
        termsOfUseText={appConfig.legal.termsOfUseText}
        appHostingUrl={new URL(appConfig.appHostingUrl, window.location.origin).href}
    />,
    appRoot
);
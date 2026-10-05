import { h, render } from 'preact';

import './style.scss';
import { appConfig } from './app-config';
import { applyUiTheme, loadUiTheme } from './ui/theme';
import { LegalPage } from './ui/legal-page';

applyUiTheme(loadUiTheme());
document.body.classList.add('standalone-legal-page');

render(
    <LegalPage
        licenseText={appConfig.legal.licenseText}
        privacyPolicyText={appConfig.legal.privacyPolicyText}
        termsOfUseText={appConfig.legal.termsOfUseText}
        appHostingUrl={new URL(appConfig.appHostingUrl, window.location.origin).href}
    />,
    document.getElementById('app')
);
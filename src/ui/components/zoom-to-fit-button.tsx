import { h } from 'preact';
import zoomToFitIcon from '../../assets/icon-zoom-to-fit.svg';

export const ZoomToFitButton = ({ onZoomToFit }: { onZoomToFit?: () => void }) => (
    <button
        type="button"
        class="zoom-to-fit-button"
        aria-label="Zoom to fit all"
        title="Zoom to fit all design geometry"
        onClick={onZoomToFit}
    >
        <img src={zoomToFitIcon} alt="" />
        <span>Zoom to fit all</span>
    </button>
);

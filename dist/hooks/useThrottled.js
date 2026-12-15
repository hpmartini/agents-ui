import { useEffect, useRef, useState } from 'react';
import { createThrottle } from '../utils/visiblePoll';
/**
 * `value`, changing at most once per `ms`: the first change shows at once, later ones within the
 * gap collapse into the newest. For refetch keys that can change every few seconds in every pane.
 */
export function useThrottled(value, ms) {
    const [shown, setShown] = useState(value);
    const latest = useRef(value);
    const [throttle] = useState(() => createThrottle(() => setShown(latest.current), ms));
    useEffect(() => {
        if (Object.is(latest.current, value))
            return;
        latest.current = value;
        throttle.call();
    }, [value, throttle]);
    useEffect(() => () => throttle.cancel(), [throttle]);
    return shown;
}

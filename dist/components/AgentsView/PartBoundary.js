import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React from 'react';
import { useLabels } from '../../labels';
class Boundary extends React.Component {
    state = { error: null };
    static getDerivedStateFromError(error) {
        return { error: error instanceof Error ? error : new Error(String(error)) };
    }
    componentDidCatch(error, info) {
        console.error('[agents-ui] part of the view failed:', error, info.componentStack);
    }
    render() {
        const { error } = this.state;
        return error
            ? this.props.fallback(error, () => this.setState({ error: null }))
            : this.props.children;
    }
}
/** An error while rendering stops this part only: it says so and opens again, the rest runs on */
export const PartBoundary = ({ name, action, children }) => {
    const t = useLabels().shell;
    const button = 'rounded border border-gray-600 px-3 py-1 text-gray-200 hover:bg-gray-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400';
    return (_jsx(Boundary, { fallback: (error, retry) => (_jsxs("div", { "data-part-failed": name, className: "flex h-full w-full flex-1 flex-col items-center justify-center gap-3 bg-gray-900 p-4 text-center text-sm text-gray-400", children: [_jsxs("div", { role: "alert", className: "max-w-prose", children: [_jsx("p", { className: "text-red-300", children: t.partFailed(name) }), _jsx("p", { className: "mt-1 break-words", children: error.message }), _jsx("p", { className: "mt-1", children: t.partFailedRest })] }), _jsxs("div", { className: "flex flex-wrap justify-center gap-2", children: [_jsx("button", { type: "button", onClick: retry, className: button, children: t.partOpenAgain }), action && (_jsx("button", { type: "button", onClick: action.onClick, className: button, children: action.label }))] })] })), children: children }));
};

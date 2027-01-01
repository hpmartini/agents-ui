import React from 'react';
interface PartBoundaryProps {
    /** What stopped, as the user knows it ("Terminal view of docs-site") */
    name: string;
    /** Another way on beside opening it again */
    action?: {
        label: string;
        onClick: () => void;
    };
    children: React.ReactNode;
}
/** An error while rendering stops this part only: it says so and opens again, the rest runs on */
export declare const PartBoundary: React.FC<PartBoundaryProps>;
export {};

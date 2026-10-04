import type { DesignBoard } from "./design-file";
import type { DesignServicesContainer } from "./design-services";

export abstract class DesignElement {
    id!: string;
    name!: string;
    description!: string;
    designServices!: DesignServicesContainer;
    designBoard?: DesignBoard | null = null;
    /**
     * The order in which this design element should be updated relative to other elements.
     * Lower values indicate earlier updates, while higher values indicate later updates.
     * 
     * TODO This is only for saving and re-importing design elements in the correct order.
     */
    updateOrderIndex!: number;
    constructor(init?: Partial<DesignElement>) {
        Object.assign(this, init);
    }

    //TODO Consider how to get dependancies out of the deisgn element and into the dependency graph or other management system.

    // TODO Design elements need a specific command to trigger updating based on dependancies - without triggering more updates (since we alreayd know the list)

    public abstract executeOrderedUpdate(sendEvents: boolean): void;
    public abstract toJSONForSave(orderInDesign: number): DesignElementJSON;
}



export type DesignElementJSON = {
    type: 'drawn-design-element' | 'design-parameter-element' | 'transform-operation-element' | 'pattern-piece-element';
    id: string;
    name: string;
    description: string;
    orderInDesign: number;
    [key: string]: any;
};

/** The place of an element on the screen, as the world's finish wants it (state/projects.ts `quiet`): centre, half size, how much gives way. */
export const spot = (node: Element | null, k: number, grow = 0) => {
    const r = node?.getBoundingClientRect();
    return r ? [{ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2, w: r.width / 2 + grow, h: r.height / 2 + grow, k }] : [];
};

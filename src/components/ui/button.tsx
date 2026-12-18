import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-xs font-semibold tracking-wider transition-all cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-sky-400/50 focus-visible:border-sky-400 disabled:pointer-events-none disabled:opacity-40 [&_svg]:pointer-events-none [&_svg]:size-3.5 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default:
          'bg-sky-400 text-slate-950 border border-sky-400 shadow-[0_0_14px_rgba(56,189,248,0.42)] hover:bg-sky-300',
        hud: 'bg-slate-900/75 text-sky-50 border border-sky-400/30 hover:border-sky-400/70 hover:bg-sky-400/15',
        outline:
          'border border-sky-400/30 bg-transparent text-sky-100 hover:bg-sky-400/15 hover:border-sky-400/65',
        ghost: 'text-sky-200 hover:bg-sky-400/15 hover:text-white',
      },
      size: {
        default: 'h-[34px] px-3.5',
        sm: 'h-[30px] px-2.5 text-[11.5px]',
        icon: 'h-7 w-7',
      },
    },
    defaultVariants: {
      variant: 'hud',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';

export { Button, buttonVariants };

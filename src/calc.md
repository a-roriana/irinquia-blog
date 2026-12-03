---
title: 关于演算
...

irinquia的演算是很简单的按值调用ANF, 加上必要的模态, 区域, 以及协议系统. 不过演算的目的只是数学合法性, 而具体实现需要讲究效率, 所以同一样东西在演算里的定义/lowering和实现里的样子完全没有关系, 可能一样, 也可能不一样.

这只是个说明性文档, 所以很多平凡的东西就不展示了.

## 基础演算

比起裸的LC, ANF提供了天然的顺序语义, 在语言里有模态这种怎么都忽略不掉顺序的东西的时候能提供点清晰的视角.

基础演算就是标准的ANF:

```irqmath
$(define (defsyn name vars hands) ...)  ;; TODO

$(defsyn {Type} #'({A} {B}) #'({A + B} {A $to B}))
$(defsyn {Value} #'({v} {Name x} {Expr e}) #'({x} {$inl v} {$inr v} {$roll v} (elam {v} {e})))
$(defsyn {Expr} #'({e} {Value v} {Name x}) #'({v} (elet {x} {e_1} {e_2}) {v_1 v_2} (eelim {v} {x_1} {e_1} {x_2} {e_2}) {$unroll v} {$absurd v} {$fix v}))
```

但是为了之后方便, 类型规则会有一些诡异的东西:

```irqmath
$(defrule {v-var} #'({x: A $in $Gamma}) #'((judge-v #'(Gamma) {x} {A})))
$(defrule {v-lam} #'((judge #'(Gamma #'({x} {A})) {e} {B})) #'((judge-v #'(Gamma) (elam {x} {e}) {A $to B})))
```

## 模态


